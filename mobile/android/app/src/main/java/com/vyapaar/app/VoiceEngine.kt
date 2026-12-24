package com.vyapaar.app

import android.annotation.SuppressLint
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaDataSource
import android.media.MediaPlayer
import android.media.MediaRecorder
import android.os.Handler
import android.os.SystemClock
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.ArrayDeque
import java.util.concurrent.Executors
import kotlin.math.sqrt

// Android supplies the microphone and speaker only. The signed-in API proxies both Gnani calls.
internal class VoiceEngine(private val context: ReactApplicationContext, private val main: Handler) {
    private class Turn(val base: String, val token: String, val language: String,
                       val text: String?, val result: Promise?) {
        @Volatile var cancelled = false
        @Volatile var connection: HttpURLConnection? = null
    }

    private val worker = Executors.newFixedThreadPool(2)
    private var current: Turn? = null
    private var player: MediaPlayer? = null
    private var speakerEnabled = true
    private val announcements = ArrayDeque<Turn>()

    fun setSpeakerEnabled(enabled: Boolean) {
        speakerEnabled = enabled
        player?.setVolume(if (enabled) 1f else 0f, if (enabled) 1f else 0f)
    }

    fun listen(base: String, token: String, language: String, result: Promise) {
        stop()
        start(Turn(base, token, language, null, result))
    }

    fun speak(base: String, token: String, language: String, text: String, result: Promise? = null) {
        val turn = Turn(base, token, language, text.take(1200), result)
        if (result != null) stop()
        // Keep background announcements out of an active recognition or confirmation turn.
        if (current != null) {
            if (current?.result == null && announcements.size < 10) announcements.addLast(turn)
            return
        }
        start(turn)
    }

    private fun start(turn: Turn) {
        current = turn
        main.postAtTime({ fail(turn, "TIMEOUT") }, turn, SystemClock.uptimeMillis() + 90000L)
        worker.execute {
            try {
                if (turn.text == null) {
                    val pcm = record(turn)
                    if (turn.cancelled) return@execute
                    main.post { if (current === turn) context.emitDeviceEvent("transcribing", true) }
                    val query = if (turn.language.isBlank()) "" else "?language=" + turn.language
                    val response = post(turn, "/transcribe" + query, "application/octet-stream", pcm)
                    val json = JSONObject(String(response, Charsets.UTF_8))
                    val transcript = json.getString("text")
                    val language = json.getString("language")
                    main.post {
                        if (current === turn) {
                            turn.result?.resolve(Arguments.createMap().apply {
                                putString("text", transcript)
                                putString("language", language)
                            })
                            finish(turn)
                        }
                    }
                } else {
                    val payload = JSONObject().put("text", turn.text).put("language", turn.language)
                    val bytes = post(turn, "/speak", "application/json", payload.toString().toByteArray())
                    main.post { if (current === turn) play(turn, bytes) }
                }
            } catch (error: Exception) {
                val code = if (error is SpeechFailure) error.reason else "SERVICE"
                main.post { fail(turn, code) }
            }
        }
    }

    private class SpeechFailure(val reason: String) : Exception()

    @SuppressLint("MissingPermission")
    private fun record(turn: Turn): ByteArray {
        val sampleRate = 16000
        val channel = AudioFormat.CHANNEL_IN_MONO
        val encoding = AudioFormat.ENCODING_PCM_16BIT
        val size = AudioRecord.getMinBufferSize(sampleRate, channel, encoding)
        if (size <= 0) throw SpeechFailure("MIC")
        val recorder = AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, sampleRate, channel,
            encoding, maxOf(size * 2, 6400))
        try {
            if (recorder.state != AudioRecord.STATE_INITIALIZED) throw SpeechFailure("MIC")
            val frame = ShortArray(320)
            val output = ByteBuffer.allocate(sampleRate * 2 * 20).order(ByteOrder.LITTLE_ENDIAN)
            val started = SystemClock.elapsedRealtime()
            var lastSpeech = 0
            var voicedSamples = 0
            var floor = 90.0
            recorder.startRecording()
            while (!turn.cancelled && output.remaining() >= frame.size * 2) {
                val elapsed = SystemClock.elapsedRealtime() - started
                if (elapsed >= 20000L) throw SpeechFailure("NO_SPEECH")
                if (voicedSamples < 960 && elapsed > 7000L) throw SpeechFailure("NO_SPEECH")
                val count = recorder.read(frame, 0, frame.size, AudioRecord.READ_NON_BLOCKING)
                if (count < 0) throw SpeechFailure("MIC")
                if (count == 0) {
                    Thread.sleep(10)
                    continue
                }
                var energy = 0.0
                for (i in 0 until count) {
                    energy += frame[i].toDouble() * frame[i]
                    output.putShort(frame[i])
                }
                val rms = sqrt(energy / count)
                if (output.position() <= 3200) {
                    // Estimate room noise during the first 100 ms, without discarding those samples.
                    floor = floor * 0.8 + minOf(rms, 1200.0) * 0.2
                }
                if (rms > maxOf(170.0, floor * 2.4)) {
                    voicedSamples += count
                    lastSpeech = output.position()
                } else {
                    floor = floor * 0.96 + rms * 0.04
                }
                // About 1.2 seconds of quiet after speech ends completes the turn.
                if (voicedSamples >= 960 && output.position() - lastSpeech >= 38400) break
            }
            if (turn.cancelled || voicedSamples < 960 || output.position() - lastSpeech < 3200) {
                throw SpeechFailure("NO_SPEECH")
            }
            return output.array().copyOf(output.position())
        } finally {
            runCatching { recorder.stop() }
            recorder.release()
        }
    }

    private fun post(turn: Turn, path: String, type: String, bytes: ByteArray): ByteArray {
        val connection = URL(turn.base + path).openConnection() as HttpURLConnection
        turn.connection = connection
        try {
            if (turn.cancelled) throw SpeechFailure("STOP")
            connection.instanceFollowRedirects = false
            connection.connectTimeout = 6000
            connection.readTimeout = 28000
            connection.requestMethod = "POST"
            connection.setRequestProperty("Authorization", "Bearer " + turn.token)
            connection.setRequestProperty("Content-Type", type)
            connection.doOutput = true
            connection.setFixedLengthStreamingMode(bytes.size)
            connection.outputStream.use { it.write(bytes) }
            when (connection.responseCode) {
                200 -> Unit
                401, 403 -> throw SpeechFailure("AUTH")
                422 -> throw SpeechFailure("NO_SPEECH")
                503 -> throw SpeechFailure("CONFIG")
                else -> throw SpeechFailure("SERVICE")
            }
            val output = ByteArrayOutputStream()
            val block = ByteArray(8192)
            connection.inputStream.use { input ->
                while (!turn.cancelled) {
                    val count = input.read(block)
                    if (count < 0) break
                    if (output.size() + count > 4_000_000) throw SpeechFailure("SERVICE")
                    output.write(block, 0, count)
                }
            }
            return output.toByteArray()
        } finally {
            turn.connection = null
            connection.disconnect()
        }
    }

    private fun play(turn: Turn, bytes: ByteArray) {
        try {
            val audio = MediaPlayer()
            player = audio
            audio.setVolume(if (speakerEnabled) 1f else 0f, if (speakerEnabled) 1f else 0f)
            audio.setDataSource(object : MediaDataSource() {
                override fun getSize() = bytes.size.toLong()
                override fun readAt(position: Long, buffer: ByteArray, offset: Int, size: Int): Int {
                    if (position < 0 || position >= bytes.size) return -1
                    val count = minOf(size, bytes.size - position.toInt())
                    System.arraycopy(bytes, position.toInt(), buffer, offset, count)
                    return count
                }
                override fun close() {}
            })
            audio.setOnPreparedListener {
                if (current === turn) runCatching { it.start() }.onFailure { fail(turn, "PLAYBACK") }
            }
            audio.setOnCompletionListener {
                if (current === turn) {
                    turn.result?.resolve(true)
                    finish(turn)
                }
            }
            audio.setOnErrorListener { _, _, _ -> fail(turn, "PLAYBACK"); true }
            audio.prepareAsync()
        } catch (_: Exception) {
            fail(turn, "PLAYBACK")
        }
    }

    private fun fail(turn: Turn, code: String) {
        if (current !== turn) return
        turn.result?.reject(code, "Speech request failed.")
        finish(turn)
    }

    private fun finish(turn: Turn) {
        turn.cancelled = true
        main.removeCallbacksAndMessages(turn)
        current = null
        player?.release()
        player = null
        turn.connection?.let { connection -> worker.execute { connection.disconnect() } }
        if (announcements.isNotEmpty()) start(announcements.removeFirst())
    }

    fun stop() {
        announcements.clear()
        current?.let { fail(it, "STOP") }
    }

    fun close() {
        stop()
        worker.shutdownNow()
    }
}
