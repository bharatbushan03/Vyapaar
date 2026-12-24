package com.vyapaar.app

import android.Manifest
import android.annotation.SuppressLint
import android.content.*
import android.content.pm.PackageManager.PERMISSION_GRANTED
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.*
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
    private val change = object : BroadcastReceiver() {
        override fun onReceive(c: Context, intent: Intent) {
            if (!enabled()) {
                speech.stop()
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
    override fun onHostPause() { monitor.pause(); speech.stop(); cancelFix?.invoke() }
    override fun onHostDestroy() { speech.stop() }
    override fun invalidate() {
        context.removeLifecycleEventListener(this)
        context.unregisterReceiver(change)
        main.post {
            cancelFix?.invoke()
            monitor.close()
            speech.close()
        }
        super.invalidate()
    }
}
