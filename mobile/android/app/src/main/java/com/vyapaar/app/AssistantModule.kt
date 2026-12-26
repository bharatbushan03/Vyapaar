package com.vyapaar.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.*
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.*
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.core.content.ContextCompat
import androidx.core.location.LocationManagerCompat
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager

class AssistantPackage : ReactPackage {
    @Suppress("OVERRIDE_DEPRECATION")
    override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
        listOf(AssistantModule(reactContext))
    override fun createViewManagers(reactContext: ReactApplicationContext) = emptyList<ViewManager<*, *>>()
}

class AssistantModule(private val context: ReactApplicationContext) :
    ReactContextBaseJavaModule(context), LifecycleEventListener {
    private val main = Handler(Looper.getMainLooper())
    private val manager = context.getSystemService(Context.LOCATION_SERVICE) as LocationManager
    private val speech = VoiceEngine(context, main)
    private val monitor = PickupMonitor(context, main, speech)
    private val sessions = SessionVault(context)
    private var cancelFix: (() -> Unit)? = null
    private var cancelStock: (() -> Unit)? = null
    private val change = object : BroadcastReceiver() {
        override fun onReceive(c: Context, intent: Intent) {
            if (!enabled()) {
                speech.stop()
                cancelStock?.invoke()
                cancelFix?.invoke()
            }
            context.emitDeviceEvent("locationChanged", enabled())
        }
    }

    init {
        context.addLifecycleEventListener(this)
        ContextCompat.registerReceiver(context, change, IntentFilter(LocationManager.MODE_CHANGED_ACTION),
            ContextCompat.RECEIVER_NOT_EXPORTED)
    }

    override fun getName() = "VyapaarAssistant"
    private fun enabled() = LocationManagerCompat.isLocationEnabled(manager)

    @ReactMethod fun locationEnabled(result: Promise) = result.resolve(enabled())

    @SuppressLint("MissingPermission")
    @ReactMethod fun locate(result: Promise) {
        main.post {
            cancelFix?.invoke()
            if (!enabled() || context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) != PERMISSION_GRANTED) {
                result.reject("LOCATION", "Enable location and allow access in Settings.")
                return@post
            }
            var done = false
            val listener = object : LocationListener {
                fun finish(fix: Location?) {
                    if (done) return
                    done = true
                    cancelFix = null
                    main.removeCallbacksAndMessages(this)
                    runCatching { manager.removeUpdates(this) }
                    if (fix == null || !enabled()) {
                        result.reject("LOCATION", "Couldn’t get a recent location. Move near a window and retry.")
                    } else {
                        result.resolve(Arguments.createMap().apply {
                            putDouble("latitude", fix.latitude)
                            putDouble("longitude", fix.longitude)
                            putDouble("accuracy", fix.accuracy.toDouble())
                        })
                    }
                }
                override fun onLocationChanged(location: Location) {
                    val age = SystemClock.elapsedRealtimeNanos() - location.elapsedRealtimeNanos
                    if (age in 0L..120_000_000_000L) finish(location)
                }
                override fun onProviderEnabled(provider: String) {}
                override fun onProviderDisabled(provider: String) {}
                @Deprecated("Legacy Android")
                override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
            }
            cancelFix = { listener.finish(null) }
            val providers = manager.getProviders(true).filter { it != LocationManager.PASSIVE_PROVIDER }
            val recent = providers.mapNotNull { runCatching { manager.getLastKnownLocation(it) }.getOrNull() }
                .filter { SystemClock.elapsedRealtimeNanos() - it.elapsedRealtimeNanos in 0L..60_000_000_000L }
                .minByOrNull { it.accuracy }
            if (recent != null) {
                listener.finish(recent)
                return@post
            }
            main.postAtTime({ listener.finish(null) }, listener, SystemClock.uptimeMillis() + 18000)
            for (provider in providers) {
                runCatching { manager.requestLocationUpdates(provider, 0L, 0f, listener, main.looper) }
            }
        }
    }

    // Stock dictation must stay on the device, even when a language pack is missing.
    @ReactMethod fun stopStock() { main.post { cancelStock?.invoke() } }
    @ReactMethod fun listenStock(language: String, result: Promise) {
        main.post {
            cancelStock?.invoke()
            if (Build.VERSION.SDK_INT < 31 || !context.hasCurrentActivity() || !enabled() ||
                context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PERMISSION_GRANTED ||
                !SpeechRecognizer.isOnDeviceRecognitionAvailable(context)) {
                result.reject("UNAVAILABLE", "On-device speech is unavailable. Type your stock update below.")
                return@post
            }
            val recognizer = runCatching { SpeechRecognizer.createOnDeviceSpeechRecognizer(context) }.getOrNull()
            if (recognizer == null) {
                result.reject("UNAVAILABLE", "On-device speech is unavailable. Type your stock update below.")
                return@post
            }
            var done = false
            fun finish(text: String?, cancelled: Boolean = false) {
                if (done) return
                done = true
                cancelStock = null
                main.removeCallbacksAndMessages(recognizer)
                recognizer.destroy()
                if (cancelled) result.reject("STOP", "Stopped")
                else if (text.isNullOrBlank()) result.reject("NO_SPEECH",
                    "Couldn’t read that on this phone. Check your offline speech language or type below.")
                else result.resolve(text)
            }
            cancelStock = { finish(null, true) }
            recognizer.setRecognitionListener(object : RecognitionListener {
                override fun onResults(results: Bundle?) =
                    finish(results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull())
                override fun onError(error: Int) = finish(null)
                override fun onReadyForSpeech(params: Bundle?) {}
                override fun onBeginningOfSpeech() {}
                override fun onRmsChanged(rms: Float) {}
                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {}
                override fun onPartialResults(results: Bundle?) {}
                override fun onEvent(eventType: Int, params: Bundle?) {}
            })
            main.postAtTime({ finish(null) }, recognizer, SystemClock.uptimeMillis() + 20000)
            runCatching {
                recognizer.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
                    putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                })
            }.onFailure { finish(null) }
        }
    }

    @ReactMethod fun listen(base: String, token: String, language: String, result: Promise) {
        main.post {
            if (enabled() && context.hasCurrentActivity()) speech.listen(base, token, language, result)
            else result.reject("STOP", "Location and an active screen are required.")
        }
    }
    @ReactMethod fun speak(base: String, token: String, language: String, text: String, result: Promise) {
        main.post { speech.speak(base, token, language, text, result) }
    }
    @ReactMethod fun stopVoice() { main.post { speech.stop() } }
    @ReactMethod fun setVoiceSpeakerEnabled(enabled: Boolean) {
        main.post { speech.setSpeakerEnabled(enabled) }
    }
    @ReactMethod fun loadSession(role: String, result: Promise) {
        try {
            result.resolve(sessions.load(role))
        } catch (failure: Exception) {
            result.reject("SESSION_STORE", "Could not load saved sign-in.", failure)
        }
    }
    @ReactMethod fun saveSession(role: String, value: String, result: Promise) {
        try {
            sessions.save(role, value)
            result.resolve(null)
        } catch (failure: Exception) {
            result.reject("SESSION_STORE", "Could not save sign-in.", failure)
        }
    }
    @ReactMethod fun clearSession(role: String, result: Promise) {
        try {
            sessions.clear(role)
            result.resolve(null)
        } catch (failure: Exception) {
            result.reject("SESSION_STORE", "Could not clear saved sign-in.", failure)
        }
    }
    @ReactMethod fun watch(role: String, token: String, url: String, audio: Boolean) {
        main.post { monitor.watch(role, token, url, audio) }
    }
    @ReactMethod fun unwatch(role: String) { main.post { monitor.remove(role) } }

    override fun onHostResume() { monitor.resume() }
    override fun onHostPause() { monitor.pause(); speech.stop(); cancelFix?.invoke(); cancelStock?.invoke() }
    override fun onHostDestroy() { speech.stop(); cancelStock?.invoke() }
    override fun invalidate() {
        context.removeLifecycleEventListener(this)
        context.unregisterReceiver(change)
        main.post {
            cancelFix?.invoke()
            cancelStock?.invoke()
            monitor.close()
            speech.close()
        }
        super.invalidate()
    }
}
