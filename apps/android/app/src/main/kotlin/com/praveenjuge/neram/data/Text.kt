package com.praveenjuge.neram.data

import java.text.BreakIterator

fun String.prefixUtf16(limit: Int): String {
    if (length <= limit) return this
    val characters = BreakIterator.getCharacterInstance()
    characters.setText(this)
    var end = 0
    while (true) {
        val next = characters.next()
        if (next == BreakIterator.DONE || next > limit) return substring(0, end)
        end = next
    }
}
