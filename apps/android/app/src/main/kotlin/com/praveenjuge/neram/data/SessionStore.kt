package com.praveenjuge.neram.data

import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.io.File
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import kotlinx.serialization.Serializable

/** A signed-in Convex Auth session. [expiresAt] is when [accessToken] expires, in ms. */
@Serializable
data class StoredSession(
    val accessToken: String,
    val refreshToken: String,
    val expiresAt: Long,
    /** The member id the backend uses for this user (`users:me`'s `userKey`). */
    val userKey: String,
    /** The workspace this session works in; null until one is chosen. */
    val workspaceId: String? = null,
)

/** What survives a restart: the session, or a sign-in still waiting in the browser. */
@Serializable
data class StoredAuth(
    val session: StoredSession? = null,
    /** The secret code of a sign-in started in the browser, collected when the app returns. */
    val pendingDeviceCode: String? = null,
    val pendingExpiresAt: Long? = null,
)

/** Encrypts bytes at rest. */
interface SecretBox {
    fun seal(plain: ByteArray): ByteArray

    fun open(sealed: ByteArray): ByteArray
}

/** AES-GCM with a key that lives in the Android Keystore and never leaves it. */
class KeystoreBox(private val alias: String = "neram-session") : SecretBox {
    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(alias, null) as? SecretKey)?.let {
            return it
        }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(
                    alias,
                    KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
                )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
        )
        return generator.generateKey()
    }

    override fun seal(plain: ByteArray): ByteArray {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.ENCRYPT_MODE, key())
        return cipher.iv + cipher.doFinal(plain)
    }

    override fun open(sealed: ByteArray): ByteArray {
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(
            Cipher.DECRYPT_MODE,
            key(),
            GCMParameterSpec(128, sealed.copyOfRange(0, IV_BYTES)),
        )
        return cipher.doFinal(sealed.copyOfRange(IV_BYTES, sealed.size))
    }

    private companion object {
        const val TRANSFORMATION = "AES/GCM/NoPadding"
        const val IV_BYTES = 12
    }
}

/** Keeps [StoredAuth] in one encrypted file. A file that can't be read counts as signed out. */
class SessionStore(private val file: File, private val box: SecretBox = KeystoreBox()) {
    @Synchronized
    fun read(): StoredAuth = runCatching {
        if (!file.exists()) return StoredAuth()
        val json = String(box.open(file.readBytes()))
        NeramJson.decodeFromString(StoredAuth.serializer(), json)
    }
        .getOrDefault(StoredAuth())

    @Synchronized
    fun write(auth: StoredAuth) {
        if (auth == StoredAuth()) {
            file.delete()
            return
        }
        file.parentFile?.mkdirs()
        val sealed = box.seal(NeramJson.encodeToString(StoredAuth.serializer(), auth).toByteArray())
        val temp = File(file.parentFile, "${file.name}.tmp")
        temp.writeBytes(sealed)
        if (!temp.renameTo(file)) {
            file.writeBytes(sealed)
            temp.delete()
        }
    }
}
