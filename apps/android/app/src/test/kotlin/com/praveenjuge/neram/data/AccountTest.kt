package com.praveenjuge.neram.data

import java.io.File
import java.nio.file.Files
import java.util.Base64
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class AccountTest {
    private fun jwt(exp: Long) =
        "h." +
            Base64.getUrlEncoder()
                .withoutPadding()
                .encodeToString("""{"exp":$exp}""".toByteArray()) +
            ".s"

    /** Leaves bytes as they are: the Keystore isn't available in unit tests. */
    private object PlainBox : SecretBox {
        override fun seal(plain: ByteArray) = plain

        override fun open(sealed: ByteArray) = sealed
    }

    /** Answers Convex HTTP calls from a table of functions, recording each request. */
    private class FakeServer(val answer: (String, JsonObject, String?) -> String) :
        ConvexHttp("https://example.convex.cloud") {
        val calls = mutableListOf<String>()

        override suspend fun post(path: String, body: String, token: String?): String {
            val request = NeramJson.parseToJsonElement(body).jsonObject
            val name = request["path"]!!.jsonPrimitive.content
            calls += name
            return answer(name, request["args"]!!.jsonObject, token)
        }
    }

    private fun success(value: String) = """{"status":"success","value":$value}"""

    private var clock = 1_000_000L

    private fun store(): SessionStore {
        val dir = Files.createTempDirectory("neram-account").toFile()
        return SessionStore(File(dir, "session.bin"), PlainBox)
    }

    private fun account(server: FakeServer, store: SessionStore = store()) =
        Account(server, store, clientName = "Neram for Pixel", now = { clock })

    private val signInServer = { status: () -> String ->
        FakeServer { name, args, token ->
            when (name) {
                "deviceAuth:start" -> {
                    assertEquals("true", args["returnToApp"].toString())
                    success(
                        """{"deviceCode":"secret","userCode":"BCDF-GHJK",
                        "verificationUri":"https://neram.example/device",
                        "verificationUriComplete":"https://neram.example/device?code=BCDF-GHJK",
                        "expiresIn":600,"interval":5}"""
                    )
                }
                "deviceAuth:poll" -> {
                    assertEquals("\"secret\"", args["deviceCode"].toString())
                    status()
                }
                "users:me" -> {
                    assertEquals(jwt(2000), token)
                    success("""{"userId":"u1","userKey":"user_1","email":"a@example.com"}""")
                }
                "organizations:current" ->
                    success("""{"organization":{"organizationId":"org_1"}}""")
                else -> error("unexpected $name")
            }
        }
    }

    @Test
    fun signsInThroughTheBrowserAndKeepsTheSession() = runTest {
        var answer = success("""{"status":"pending"}""")
        val server = signInServer { answer }
        val store = store()
        val account = account(server, store)
        account.load()
        assertEquals(Account.State.SignedOut(), account.state.value)

        assertEquals("https://neram.example/device?code=BCDF-GHJK", account.startSignIn())
        assertEquals(Account.State.SigningIn, account.state.value)

        // Back in the app before approving: still waiting.
        account.finishSignIn()
        assertEquals(Account.State.SigningIn, account.state.value)

        answer =
            success(
                """{"status":"approved","accessToken":"${jwt(2000)}","refreshToken":"r1",
                "refreshTokenExpiresAt":9}"""
            )
        account.finishSignIn()
        assertEquals(Account.State.SignedIn("user_1", "org_1"), account.state.value)
        // The callback and onResume both arrive; the second has nothing to collect.
        account.finishSignIn()
        assertEquals(1, server.calls.count { it == "users:me" })

        // A restart reads the same session.
        val again = account(server, store)
        again.load()
        assertEquals(Account.State.SignedIn("user_1", "org_1"), again.state.value)
        assertEquals(jwt(2000), again.accessToken())
    }

    @Test
    fun aDeniedSignInEndsWithAMessage() = runTest {
        val server = signInServer { success("""{"status":"denied"}""") }
        val account = account(server)
        account.load()
        account.startSignIn()
        account.finishSignIn()
        assertEquals(
            Account.State.SignedOut("Sign-in was cancelled in the browser."),
            account.state.value,
        )
    }

    @Test
    fun refreshesNearExpiryAndSignsOutWhenTheSessionEnds() = runTest {
        var rotated = true
        val server = FakeServer { name, args, _ ->
            when (name) {
                "auth:refreshSession" -> {
                    if (rotated) {
                        assertEquals("\"r1\"", args["refreshToken"].toString())
                        success(
                            """{"kind":"rotated","tokens":{"accessToken":"${jwt(3000)}",
                            "refreshToken":"r2","refreshTokenExpiresAt":9,"userId":"u"}}"""
                        )
                    } else success("""{"kind":"noSession"}""")
                }
                "auth:signOut" -> success("null")
                else -> error("unexpected $name")
            }
        }
        val store = store()
        store.write(
            StoredAuth(
                session =
                    StoredSession(
                        accessToken = jwt(1010),
                        refreshToken = "r1",
                        expiresAt = 1_010_000,
                        userKey = "user_1",
                        workspaceId = "org_1",
                    )
            )
        )
        val account = account(server, store)
        account.load()

        // 10 seconds left: inside the refresh window.
        assertEquals(jwt(3000), account.accessToken())
        assertEquals("r2", store.read().session?.refreshToken)
        assertEquals(3_000_000L, store.read().session?.expiresAt)
        // Fresh now: no second refresh.
        account.accessToken()
        assertEquals(1, server.calls.count { it == "auth:refreshSession" })

        clock = 2_990_000
        rotated = false
        try {
            account.accessToken()
            fail("expected SignedOut")
        } catch (expected: NeramError.SignedOut) {}
        assertEquals(
            Account.State.SignedOut("Your session ended. Sign in again."),
            account.state.value,
        )
        assertNull(store.read().session)
    }

    @Test
    fun switchingAndSigningOut() = runTest {
        val server = FakeServer { name, _, _ ->
            assertEquals("auth:signOut", name)
            success("null")
        }
        val store = store()
        store.write(
            StoredAuth(
                session = StoredSession(jwt(9999), "r1", 9_999_000, "user_1", workspaceId = null)
            )
        )
        val account = account(server, store)
        account.load()
        assertEquals(Account.State.SignedIn("user_1", null), account.state.value)
        account.useWorkspace("org_2")
        assertEquals(Account.State.SignedIn("user_1", "org_2"), account.state.value)
        assertEquals("org_2", store.read().session?.workspaceId)

        account.signOut()
        assertEquals(Account.State.SignedOut(), account.state.value)
        assertEquals(listOf("auth:signOut"), server.calls)
        assertEquals(StoredAuth(), store.read())
    }

    @Test
    fun httpResponsesDecodeServerErrors() {
        assertEquals(
            "1",
            ConvexHttp.parseResponse("""{"status":"success","value":1}""").toString(),
        )
        val error = runCatching {
            ConvexHttp.parseResponse(
                """{"status":"error","errorMessage":"x",
                        "errorData":{"code":"NOT_FOUND","message":"Workspace not found."}}"""
            )
        }
            .exceptionOrNull()
        assertTrue(error is NeramError.Server)
        assertEquals("NOT_FOUND", (error as NeramError.Server).code)
        assertTrue(
            runCatching { ConvexHttp.parseResponse("""{"status":"error","errorMessage":"boom"}""") }
                .exceptionOrNull() is NeramError.Unexpected
        )
    }
}
