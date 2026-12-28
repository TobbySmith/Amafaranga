package rw.amafaranga.app.data

import android.content.Context
import androidx.security.crypto.EncryptedSharedPreferences
import androidx.security.crypto.MasterKey
import io.github.jan.supabase.SupabaseClient
import io.github.jan.supabase.auth.Auth
import io.github.jan.supabase.auth.auth
import io.github.jan.supabase.auth.providers.builtin.Email
import io.github.jan.supabase.auth.status.SessionStatus
import io.github.jan.supabase.createSupabaseClient
import io.github.jan.supabase.postgrest.Postgrest
import io.github.jan.supabase.postgrest.postgrest
import io.github.jan.supabase.realtime.PostgresAction
import io.github.jan.supabase.realtime.Realtime
import io.github.jan.supabase.realtime.RealtimeChannel
import io.github.jan.supabase.realtime.channel
import io.github.jan.supabase.realtime.postgresChangeFlow
import io.github.jan.supabase.realtime.realtime
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.launchIn
import kotlinx.coroutines.flow.onEach
import rw.amafaranga.app.BuildConfig
import java.net.URI

class SupabaseConfigStore(context: Context) {
    private val masterKey = MasterKey.Builder(context)
        .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
        .build()

    private val prefs = EncryptedSharedPreferences.create(
        context,
        "amafaranga_secure_prefs",
        masterKey,
        EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
        EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
    )

    var supabaseUrl: String
        get() = prefs.getString("supabase_url", "").orEmpty().ifBlank { BuildConfig.SUPABASE_URL }
        set(value) = prefs.edit().putString("supabase_url", value.trim()).apply()

    var supabaseAnonKey: String
        get() = prefs.getString("supabase_anon_key", "").orEmpty().ifBlank { BuildConfig.SUPABASE_ANON_KEY }
        set(value) = prefs.edit().putString("supabase_anon_key", value.trim()).apply()

    var biometricLockEnabled: Boolean
        get() = prefs.getBoolean("biometric_lock_enabled", false)
        set(value) = prefs.edit().putBoolean("biometric_lock_enabled", value).apply()

    fun isConfigured(): Boolean {
        val url = supabaseUrl.trim()
        val key = supabaseAnonKey.trim()
        if (url.isBlank() || key.isBlank() || url.contains("your-project-id")) return false
        return try {
            val uri = URI(url)
            uri.scheme.equals("https", ignoreCase = true) && !uri.host.isNullOrBlank()
        } catch (_: Exception) {
            false
        }
    }
}

class SupabaseManager(private val configStore: SupabaseConfigStore) {

    @Volatile
    private var client: SupabaseClient? = null
    private var realtimeChannel: RealtimeChannel? = null

    fun ensureClient(): SupabaseClient {
        val existing = client
        if (existing != null) return existing
        require(configStore.isConfigured()) {
            "Configure a valid HTTPS Supabase URL and Anon Key first."
        }
        val created = createSupabaseClient(
            supabaseUrl = configStore.supabaseUrl.trim(),
            supabaseKey = configStore.supabaseAnonKey.trim()
        ) {
            install(Auth) {
                autoLoadFromStorage = true
                autoSaveToStorage = true
                alwaysAutoRefresh = true
            }
            install(Postgrest)
            install(Realtime)
        }
        client = created
        return created
    }

    fun resetClient() {
        realtimeChannel = null
        client = null
    }

    fun sessionStatusFlow(): StateFlow<SessionStatus> =
        ensureClient().auth.sessionStatus

    fun currentUserId(): String? = runCatching {
        ensureClient().auth.currentUserOrNull()?.id
    }.getOrNull()

    fun currentUserEmail(): String? = runCatching {
        ensureClient().auth.currentUserOrNull()?.email
    }.getOrNull()

    suspend fun signIn(email: String, password: String) {
        ensureClient().auth.signInWith(Email) {
            this.email = email.trim()
            this.password = password
        }
    }

    suspend fun signUp(email: String, password: String) {
        ensureClient().auth.signUpWith(Email) {
            this.email = email.trim()
            this.password = password
        }
    }

    suspend fun signOut() {
        disconnectRealtime()
        ensureClient().auth.signOut()
    }

    suspend fun fetchExpenses(userId: String): List<ExpenseRow> =
        ensureClient().postgrest.from("expense_transactions")
            .select { filter { eq("user_id", userId) } }
            .decodeList()

    suspend fun fetchIncome(userId: String): List<IncomeRow> =
        ensureClient().postgrest.from("income_transactions")
            .select { filter { eq("user_id", userId) } }
            .decodeList()

    suspend fun fetchSavingsGoals(userId: String): List<SavingsGoalRow> =
        ensureClient().postgrest.from("savings_goals")
            .select { filter { eq("user_id", userId) } }
            .decodeList()

    suspend fun fetchSavingsTransactions(userId: String): List<SavingsTransactionRow> =
        ensureClient().postgrest.from("savings_transactions")
            .select { filter { eq("user_id", userId) } }
            .decodeList()

    suspend fun fetchCreditors(userId: String): List<CreditorRow> =
        ensureClient().postgrest.from("creditors")
            .select { filter { eq("user_id", userId) } }
            .decodeList()

    suspend fun fetchCreditorTransactions(userId: String): List<CreditorTransactionRow> =
        ensureClient().postgrest.from("creditor_transactions")
            .select { filter { eq("user_id", userId) } }
            .decodeList()

    suspend fun upsertExpense(row: ExpenseRow) {
        ensureClient().postgrest.from("expense_transactions").upsert(row)
    }

    suspend fun upsertIncome(row: IncomeRow) {
        ensureClient().postgrest.from("income_transactions").upsert(row)
    }

    suspend fun upsertSavingsGoal(row: SavingsGoalRow) {
        ensureClient().postgrest.from("savings_goals").upsert(row)
    }

    suspend fun upsertSavingsTransaction(row: SavingsTransactionRow) {
        ensureClient().postgrest.from("savings_transactions").upsert(row)
    }

    suspend fun upsertCreditor(row: CreditorRow) {
        ensureClient().postgrest.from("creditors").upsert(row)
    }

    suspend fun upsertCreditorTransaction(row: CreditorTransactionRow) {
        ensureClient().postgrest.from("creditor_transactions").upsert(row)
    }

    suspend fun deleteExpense(userId: String, id: String) {
        ensureClient().postgrest.from("expense_transactions")
            .delete { filter { eq("user_id", userId); eq("id", id) } }
    }

    suspend fun deleteCreditor(userId: String, id: String) {
        ensureClient().postgrest.from("creditors")
            .delete { filter { eq("user_id", userId); eq("id", id) } }
    }

    suspend fun subscribeRealtime(
        userId: String,
        scope: CoroutineScope,
        onChange: suspend (table: String) -> Unit
    ) {
        disconnectRealtime()
        val supabase = ensureClient()
        val channel = supabase.channel("amafaranga-android-sync-$userId")
        realtimeChannel = channel

        val tables = listOf(
            "salary_configs",
            "income_transactions",
            "expense_transactions",
            "budget_categories",
            "monthly_budgets",
            "savings_goals",
            "savings_transactions",
            "creditors",
            "creditor_transactions"
        )

        tables.forEach { tableName ->
            channel.postgresChangeFlow<PostgresAction>(schema = "public") {
                table = tableName
            }.onEach {
                onChange(tableName)
            }.launchIn(scope)
        }

        channel.subscribe()
    }

    suspend fun disconnectRealtime() {
        val ch = realtimeChannel ?: return
        realtimeChannel = null
        runCatching {
            ensureClient().realtime.removeChannel(ch)
        }
    }
}
