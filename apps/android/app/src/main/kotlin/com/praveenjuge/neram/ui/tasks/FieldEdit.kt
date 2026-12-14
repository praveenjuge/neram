package com.praveenjuge.neram.ui.tasks

data class FieldEdit(
    val draft: String? = null,
    val saved: String? = null,
    val savesInFlight: Int = 0,
) {
    val isSaving: Boolean
        get() = savesInFlight > 0

    val isIdle: Boolean
        get() = this == FieldEdit()

    fun known(live: String): String = saved ?: live

    fun beginSave(value: String) = copy(saved = value, savesInFlight = savesInFlight + 1)

    fun endSave() = copy(savesInFlight = savesInFlight - 1)

    fun forget(saved: String) = if (this.saved == saved) copy(saved = null) else this

    fun settle(live: String) = if (live == saved || !isSaving) copy(saved = null) else this
}
