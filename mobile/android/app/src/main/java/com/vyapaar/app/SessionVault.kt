package com.vyapaar.app

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

internal class SessionVault(context: Context) {
    private val preferences = context.getSharedPreferences("vyapaar_sessions", Context.MODE_PRIVATE)

    @Synchronized
    fun load(role: String): String? {
        val value = preferences.getString(key(role), null) ?: return null
        val payload = Base64.decode(value, Base64.NO_WRAP)
        if (payload.size <= IV_LENGTH + TAG_LENGTH_BYTES) {
            throw IllegalStateException("Saved sign-in data is incomplete.")
        }
        val iv = payload.copyOfRange(0, IV_LENGTH)
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, secretKey(), GCMParameterSpec(TAG_LENGTH_BITS, iv))
        cipher.updateAAD(role.toByteArray(Charsets.UTF_8))
        return String(cipher.doFinal(payload, IV_LENGTH, payload.size - IV_LENGTH), Charsets.UTF_8)
    }

    @Synchronized
    fun save(role: String, value: String) {
        require(value.length <= MAX_SESSION_LENGTH) { "Saved sign-in data is too large." }
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, secretKey())
        cipher.updateAAD(role.toByteArray(Charsets.UTF_8))
        val encrypted = cipher.doFinal(value.toByteArray(Charsets.UTF_8))
        val encoded = Base64.encodeToString(cipher.iv + encrypted, Base64.NO_WRAP)
        if (!preferences.edit().putString(key(role), encoded).commit()) {
            throw IllegalStateException("Could not save sign-in data.")
        }
    }

    @Synchronized
    fun clear(role: String) {
        if (!preferences.edit().remove(key(role)).commit()) {
            throw IllegalStateException("Could not clear saved sign-in data.")
        }
    }

    private fun key(role: String): String {
        require(role == "customer" || role == "shopkeeper") { "Invalid account role." }
        return "session_$role"
    }

    private fun secretKey(): SecretKey {
        val store = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val saved = store.getKey(KEY_ALIAS, null) as? SecretKey
        if (saved != null) return saved

        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE)
        generator.init(KeyGenParameterSpec.Builder(KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build())
        return generator.generateKey()
    }

    private companion object {
        const val ANDROID_KEYSTORE = "AndroidKeyStore"
        const val KEY_ALIAS = "vyapaar.session.key.v1"
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val IV_LENGTH = 12
        const val TAG_LENGTH_BITS = 128
        const val TAG_LENGTH_BYTES = TAG_LENGTH_BITS / 8
        const val MAX_SESSION_LENGTH = 4096
    }
}
