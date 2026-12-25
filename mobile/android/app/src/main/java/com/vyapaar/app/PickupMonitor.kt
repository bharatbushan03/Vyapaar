package com.vyapaar.app

import android.app.*
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactApplicationContext
import org.json.JSONArray
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

private const val TRACKING = "tracking"
private const val ALERTS = "pickups"

private fun message(context: Context, channel: String, title: String, body: String): Notification {
    val intent = PendingIntent.getActivity(context, 0, Intent(context, MainActivity::class.java),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    return NotificationCompat.Builder(context, channel)
        .setSmallIcon(R.drawable.ic_pickup).setContentTitle(title).setContentText(body)
        .setStyle(NotificationCompat.BigTextStyle().bigText(body)).setContentIntent(intent)
        .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
        .setPriority(if (channel == ALERTS) NotificationCompat.PRIORITY_HIGH else NotificationCompat.PRIORITY_LOW)
        .setOngoing(channel == TRACKING).setAutoCancel(channel == ALERTS).build()
}

// The service keeps the in-memory monitor alive during a shift or an active pickup.
// No credentials are persisted, passed via intents, or restored after process death.
class PickupService : Service() {
    companion object {
        var running = false
            private set
    }
    override fun onBind(intent: Intent?) = null
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        startForeground(1, message(this, TRACKING, "Vyapaar pickup alerts", "Checking for order updates"))
        running = true
        return START_NOT_STICKY
    }
    override fun onTimeout(startId: Int, fgsType: Int) { stopSelf() }
    override fun onDestroy() {
        running = false
        super.onDestroy()
    }
}

internal class PickupMonitor(
    private val context: ReactApplicationContext, private val main: Handler, private val speech: VoiceEngine
) {
    private class Watch(val role: String, val token: String, val url: String, var audio: Boolean) {
        var active = false
        var last: String? = null
        var errors = 0
        var busy = false
        var notified = setOf<String>()
    }
    private val watches = mutableMapOf<String, Watch>()
    private val worker = Executors.newFixedThreadPool(2)
    private val notifications = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    private val service = Intent(context, PickupService::class.java)
    private var started = false
    private var visible = false

    init {
        if (Build.VERSION.SDK_INT >= 26) {
            notifications.createNotificationChannel(NotificationChannel(TRACKING, "Tracking pickups", NotificationManager.IMPORTANCE_LOW))
            notifications.createNotificationChannel(NotificationChannel(ALERTS, "Order alerts", NotificationManager.IMPORTANCE_HIGH))
        }
    }

    fun watch(role: String, token: String, url: String, audio: Boolean) {
        if (watches[role]?.token != token) {
            remove(role)
            watches[role] = Watch(role, token, url, audio)
        }
        val watch = watches.getValue(role)
        watch.audio = audio
        poll(watch)
    }

    fun remove(role: String) {
        val old = watches.remove(role) ?: return
        main.removeCallbacksAndMessages(old)
        old.notified.forEach { notifications.cancel(role + it, 2) }
        if (role == "seller") speech.stop()
        updateService()
    }

    fun resume() {
        visible = true
        started = PickupService.running
        updateService()
        watches.values.forEach { poll(it) }
    }

    fun pause() { visible = false }

    private fun updateService() {
        val needed = watches.values.any { it.active } && notifications.areNotificationsEnabled()
        if (!needed && started) {
            context.stopService(service)
            started = false
        } else if (visible && needed && !started) {
            started = runCatching { ContextCompat.startForegroundService(context, service) }.isSuccess
        }
    }

    private fun poll(w: Watch) {
        main.removeCallbacksAndMessages(w)
        if (w.busy || (!visible && (!w.active || !PickupService.running))) return
        w.busy = true
        worker.execute {
            var status = 0
            val data = runCatching {
                val connection = URL(w.url).openConnection() as HttpURLConnection
                try {
                    connection.instanceFollowRedirects = false
                    connection.connectTimeout = 8000
                    connection.readTimeout = 10000
                    connection.setRequestProperty("Authorization", "Bearer " + w.token)
                    status = connection.responseCode
                    if (status == 200) connection.inputStream.bufferedReader().use { JSONArray(it.readText()) } else null
                } finally {
                    connection.disconnect()
                }
            }.getOrNull()
            main.post {
                if (watches[w.role] !== w) return@post
                w.busy = false
                if (status == 401 || status == 403) {
                    emit(w, "expired")
                    remove(w.role)
                    return@post
                }
                if (data == null) {
                    w.errors++
                    if (w.errors == 2) emit(w, "offline")
                } else {
                    if (w.errors >= 2) emit(w, "connected")
                    w.errors = 0
                    process(w, data)
                }
                val delay = if (w.errors > 0 || !w.active) 45000L else 12000L
                main.postAtTime({ poll(w) }, w, android.os.SystemClock.uptimeMillis() + delay)
            }
        }
    }

    private fun process(w: Watch, data: JSONArray) {
        val seller = w.role == "seller"
        w.active = seller || data.length() > 0
        updateService()
        val current = mutableSetOf<String>()
        val snapshot = data.toString()
        if (w.last != snapshot) {
            emit(w, "changed")
            w.last = snapshot
        }
        for (index in 0 until data.length()) {
            val row = data.optJSONObject(index) ?: continue
            if (row.optString("status") != (if (seller) "placed" else "ready")) continue
            val id = row.optString("id")
            current.add(id)
            if (id in w.notified) continue
            val shop = row.optString("shop_name")
            val title = row.optString("title", if (seller) "New pickup · " + shop else "Ready for pickup")
            val body = row.optString("body", if (seller) row.optString("customer_name") + " ordered " +
                row.optString("items") else "Your order is ready at " + shop + ".")
            if (notifications.areNotificationsEnabled()) {
                runCatching { notifications.notify(w.role + id, 2, message(context, ALERTS, title, body)) }
            }
            if (seller && w.audio) speech.speak(w.url.substringBeforeLast("/pickup/updates") + "/assistant",
                w.token, row.optString("language", "en-IN"), shop + ". " + body)
            emit(w, "alert", body, row.optInt("shop_id"), id, row.optString("language", "en-IN"))
        }
        (w.notified - current).forEach { notifications.cancel(w.role + it, 2) }
        w.notified = current
    }

    private fun emit(w: Watch, event: String, body: String = "", shop: Int = 0,
                     id: String = "", language: String = "en-IN") {
        context.emitDeviceEvent("pickupUpdate", Arguments.createMap().apply {
            putString("role", w.role)
            putString("event", event)
            putString("body", body)
            putInt("shopId", shop)
            putString("id", id)
            putString("language", language)
        })
    }

    fun close() {
        watches.keys.toList().forEach { remove(it) }
        worker.shutdownNow()
    }
}
