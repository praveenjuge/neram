package com.praveenjuge.neram.data

import com.praveenjuge.neram.data.model.Page
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

class PagedQuery<T>(
    private val pageSize: Int = 20,
    private val loadsAllPages: Boolean = false,
    private val makeQuery: (PageRequest) -> Query<Page<T>>,
) {
    enum class Status {
        LoadingFirstPage,
        LoadingMore,
        CanLoadMore,
        SavedOnly,
        Exhausted,
    }

    data class State<T>(
        val items: List<T> = emptyList(),
        val status: Status = Status.LoadingFirstPage,
        val error: NeramError? = null,
    )

    private val _state = MutableStateFlow(State<T>())
    val state: StateFlow<State<T>> = _state.asStateFlow()

    private class Slot<T>(val id: Int, val request: PageRequest, var result: Page<T>? = null) {
        var job: Job? = null
        var halves: List<Slot<T>>? = null

        fun cancel() {
            job?.cancel()
            halves?.forEach { it.job?.cancel() }
        }
    }

    private val slots = mutableListOf<Slot<T>>()
    private var nextSlotId = 0
    private var client: NeramClient? = null
    private var scope: CoroutineScope? = null

    suspend fun run(client: NeramClient) {
        coroutineScope {
            this@PagedQuery.client = client
            this@PagedQuery.scope = this
            try {
                restart()
                awaitCancellation()
            } finally {
                stopAll()
                this@PagedQuery.scope = null
            }
        }
    }

    fun loadMore() {
        val last = slots.lastOrNull() ?: return
        val result = last.result ?: return
        if (_state.value.status != Status.CanLoadMore) return
        changeSlots {
            if (last.request.endCursor == null) {
                replace(
                    slots.lastIndex,
                    PageRequest(pageSize, last.request.cursor, result.continueCursor),
                    keeping = result,
                )
            }
            append(PageRequest(pageSize, result.continueCursor))
        }
    }

    fun retry() {
        restart()
    }

    private fun restart() = changeSlots {
        stopAll()
        slots.clear()
        _state.value = State()
        append(PageRequest(pageSize))
    }

    private fun append(request: PageRequest) {
        addSlots(request) { slots += it }
    }

    private fun replace(index: Int, request: PageRequest, keeping: Page<T>?) {
        slots[index].cancel()
        addSlots(request) { (slot) ->
            slot.result = keeping
            slots[index] = slot
        }
    }

    private fun split(slot: Slot<T>, splitCursor: String, endCursor: String) {
        addSlots(
            PageRequest(pageSize, slot.request.cursor, splitCursor),
            PageRequest(pageSize, splitCursor, endCursor),
        ) {
            slot.halves = it
        }
    }

    private fun addSlots(vararg requests: PageRequest, register: (List<Slot<T>>) -> Unit) {
        val added = requests.map { Slot<T>(nextSlotId++, it) }
        register(added)
        added.forEach(::subscribe)
    }

    private fun subscribe(slot: Slot<T>) {
        val client = client ?: return
        val scope = scope ?: return
        val cached = slot.request.cursor == null && slot.request.endCursor == null
        slot.job = scope.launch {
            try {
                client.observe(makeQuery(slot.request), cached).collect { receive(it, slot.id) }
            } catch (error: NeramError) {
                fail(error, slot.id)
            }
        }
    }

    private fun receive(page: Page<T>, slotId: Int) {
        val index = slots.indexOfFirst { it.id == slotId }
        if (index < 0) return receiveHalf(page, slotId)
        changeSlots {
            val slot = slots[index]
            slot.result = page
            val splitCursor = page.splitCursor
            if (splitCursor != null && page.pageStatus != null && slot.halves == null) {
                split(slot, splitCursor, endCursor = slot.request.endCursor ?: page.continueCursor)
            }
            _state.value = _state.value.copy(error = null)
        }
    }

    private fun receiveHalf(page: Page<T>, slotId: Int) {
        val parentIndex = slots.indexOfFirst { parent ->
            parent.halves?.any { it.id == slotId } == true
        }
        if (parentIndex < 0) return
        val parent = slots[parentIndex]
        val halves = parent.halves ?: return
        halves.first { it.id == slotId }.result = page
        if (halves.any { it.result == null }) return
        changeSlots {
            parent.job?.cancel()
            slots.removeAt(parentIndex)
            slots.addAll(parentIndex, halves)
        }
    }

    private fun fail(error: NeramError, slotId: Int) {
        val index = slots.indexOfFirst { it.id == slotId }
        if (index == 0) {
            changeSlots { _state.value = _state.value.copy(error = error) }
        } else if (
            index > 0 || slots.any { parent -> parent.halves?.any { it.id == slotId } == true }
        ) {
            restart()
        }
    }

    private fun stopAll() {
        slots.forEach { it.cancel() }
    }

    private inline fun changeSlots(change: () -> Unit) {
        change()
        publish()
    }

    private fun publish() {
        val status =
            when {
                slots.firstOrNull()?.result == null -> Status.LoadingFirstPage
                slots.any { it.result == null } -> Status.LoadingMore
                slots.lastOrNull()?.result?.isDone == true -> Status.Exhausted
                client?.isLive == false -> Status.SavedOnly
                else -> Status.CanLoadMore
            }
        _state.value =
            _state.value.copy(items = slots.flatMap { it.result?.page.orEmpty() }, status = status)
        if (loadsAllPages && status == Status.CanLoadMore) loadMore()
    }
}
