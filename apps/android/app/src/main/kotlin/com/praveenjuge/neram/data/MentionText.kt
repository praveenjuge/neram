package com.praveenjuge.neram.data

import com.praveenjuge.neram.data.model.Mention

object MentionText {
    sealed interface Segment {
        data class Text(val text: String) : Segment

        data class Tag(val mention: Mention) : Segment
    }

    data class Query(val query: String, val start: Int)

    fun segments(body: String, mentions: List<Mention>): List<Segment> {
        val segments = mutableListOf<Segment>()
        var cursor = 0
        for (mention in mentions.sortedBy { it.start }) {
            val start = mention.start.toInt()
            val end = start + mention.length.toInt()
            if (start < cursor || end > body.length || mention.length <= 0) continue
            if (!isBoundary(body, start) || !isBoundary(body, end)) continue
            if (start > cursor) segments += Segment.Text(body.substring(cursor, start))
            segments += Segment.Tag(mention)
            cursor = end
        }
        if (cursor < body.length) segments += Segment.Text(body.substring(cursor))
        return segments
    }

    fun query(text: String, caret: Int): Query? {
        var index = caret.coerceIn(0, text.length)
        while (index > 0) {
            val character = text[index - 1]
            if (character == '@') {
                val at = index - 1
                if (at > 0 && text[at - 1] != ' ' && text[at - 1] != '\n') return null
                return Query(text.substring(at + 1, caret), at)
            }
            if (character == ' ' || character == '\n') return null
            index -= 1
        }
        return null
    }

    fun mentions(body: String, tokens: List<Pair<String, String>>): List<Mention> {
        val taken = mutableListOf<IntRange>()
        val mentions = mutableListOf<Mention>()
        for ((subject, label) in tokens) {
            val text = "@$label"
            var start = body.indexOf(text)
            while (start >= 0) {
                val span = start until start + text.length
                if (taken.none { it.first <= span.last && span.first <= it.last }) break
                start = body.indexOf(text, start + 1)
            }
            if (start < 0) continue
            taken += start until start + text.length
            mentions += Mention(start.toDouble(), text.length.toDouble(), subject, label)
        }
        return mentions.sortedBy { it.start }
    }

    private fun isBoundary(text: String, index: Int) =
        index == 0 || index == text.length || !text[index].isLowSurrogate()
}
