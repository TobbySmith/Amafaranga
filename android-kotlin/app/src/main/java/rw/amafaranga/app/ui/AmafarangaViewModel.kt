package rw.amafaranga.app.ui

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import io.github.jan.supabase.auth.status.SessionStatus
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import rw.amafaranga.app.data.CreditorRow
import rw.amafaranga.app.data.CreditorTransactionRow
import rw.amafaranga.app.data.CreditorUiItem
import rw.amafaranga.app.data.ExpenseRow
import rw.amafaranga.app.data.IncomeRow
import rw.amafaranga.app.data.RwandaMacroRepository
import rw.amafaranga.app.data.RwandaMacroSnapshot
import rw.amafaranga.app.data.SavingsBucketUiItem
import rw.amafaranga.app.data.SavingsGoalRow
import rw.amafaranga.app.data.SavingsTransactionRow
import rw.amafaranga.app.data.SupabaseConfigStore
import rw.amafaranga.app.data.SupabaseManager
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.UUID

data class AmafarangaUiState(
    val isConfigured: Boolean = false,
    val isSignedIn: Boolean = false,
    val userEmail: String = "",
    val supabaseUrl: String = "",
    val supabaseAnonKey: String = "",
    val biometricEnabled: Boolean = false,
    val syncStatus: String = "Idle",
    val errorMessage: String? = null,
    val infoMessage: String? = null,
    val income: List<IncomeRow> = emptyList(),
    val expenses: List<ExpenseRow> = emptyList(),
    val savingsBuckets: List<SavingsBucketUiItem> = emptyList(),
    val creditors: List<CreditorUiItem> = emptyList(),
    val macro: RwandaMacroSnapshot = RwandaMacroSnapshot()
) {
    val totalIncome: Double get() = income.sumOf { it.amount }
    val totalExpenses: Double get() = expenses.sumOf { it.amount }
    val totalSavings: Double get() = savingsBuckets.sumOf { it.balance }
    val remainingBalance: Double get() = totalIncome - totalExpenses - totalSavings
    val totalDebtOwed: Double get() = creditors.sumOf { it.remaining }
}

class AmafarangaViewModel(application: Application) : AndroidViewModel(application) {
    val configStore = SupabaseConfigStore(application)
    private val supabase = SupabaseManager(configStore)
    private val macroRepo = RwandaMacroRepository()

    private val _uiState = MutableStateFlow(
        AmafarangaUiState(
            isConfigured = configStore.isConfigured(),
            supabaseUrl = configStore.supabaseUrl,
            supabaseAnonKey = configStore.supabaseAnonKey,
            biometricEnabled = configStore.biometricLockEnabled
        )
    )
    val uiState: StateFlow<AmafarangaUiState> = _uiState.asStateFlow()

    private var sessionJob: Job? = null
    private var activeUserId: String? = null

    init {
        viewModelScope.launch {
            macroRepo.observeLiveMacro().collect { snapshot ->
                _uiState.update { it.copy(macro = snapshot) }
            }
        }
        if (configStore.isConfigured()) {
            observeAuthSession()
        }
    }

    private fun observeAuthSession() {
        sessionJob?.cancel()
        sessionJob = viewModelScope.launch {
            runCatching {
                supabase.sessionStatusFlow().collect { status ->
                    when (status) {
                        is SessionStatus.Authenticated -> {
                            val uid = status.session.user?.id ?: return@collect
                            val email = status.session.user?.email.orEmpty()
                            _uiState.update {
                                it.copy(
                                    isSignedIn = true,
                                    userEmail = email
                                )
                            }
                            if (activeUserId != uid) {
                                activeUserId = uid
                                syncAllAndSubscribe(uid)
                            }
                        }
                        is SessionStatus.NotAuthenticated -> {
                            activeUserId = null
                            _uiState.update {
                                it.copy(
                                    isSignedIn = false,
                                    userEmail = "",
                                    syncStatus = "Signed out"
                                )
                            }
                        }
                        else -> Unit
                    }
                }
            }
        }
    }

    fun saveSupabaseConfig(url: String, anonKey: String) {
        configStore.supabaseUrl = url.trim()
        configStore.supabaseAnonKey = anonKey.trim()
        activeUserId = null
        supabase.resetClient()
        val ok = configStore.isConfigured()
        _uiState.update {
            it.copy(
                isConfigured = ok,
                supabaseUrl = configStore.supabaseUrl,
                supabaseAnonKey = configStore.supabaseAnonKey,
                errorMessage = if (ok) null else "Enter a valid HTTPS Supabase URL and Anon Key.",
                infoMessage = if (ok) "Supabase project saved. Sign in once to sync live." else null
            )
        }
        if (ok) {
            observeAuthSession()
        }
    }

    fun setBiometricEnabled(enabled: Boolean) {
        configStore.biometricLockEnabled = enabled
        _uiState.update { it.copy(biometricEnabled = enabled) }
    }

    fun clearBanner() {
        _uiState.update { it.copy(errorMessage = null, infoMessage = null) }
    }

    fun signIn(email: String, password: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(syncStatus = "Signing in…", errorMessage = null) }
            runCatching {
                supabase.signIn(email, password)
                val uid = supabase.currentUserId() ?: error("No active session returned.")
                _uiState.update {
                    it.copy(
                        isSignedIn = true,
                        userEmail = supabase.currentUserEmail() ?: email.trim()
                    )
                }
                if (activeUserId != uid) {
                    activeUserId = uid
                    syncAllAndSubscribe(uid)
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(syncStatus = "Error", errorMessage = err.message ?: "Sign-in failed.")
                }
            }
        }
    }

    fun signUp(email: String, password: String) {
        viewModelScope.launch {
            _uiState.update { it.copy(syncStatus = "Creating account…", errorMessage = null) }
            runCatching {
                supabase.signUp(email, password)
                val uid = supabase.currentUserId()
                if (uid != null) {
                    _uiState.update {
                        it.copy(isSignedIn = true, userEmail = email.trim())
                    }
                    if (activeUserId != uid) {
                        activeUserId = uid
                        syncAllAndSubscribe(uid)
                    }
                } else {
                    _uiState.update {
                        it.copy(
                            syncStatus = "Idle",
                            infoMessage = "Account created. Verify your email, then sign in."
                        )
                    }
                }
            }.onFailure { err ->
                _uiState.update {
                    it.copy(syncStatus = "Error", errorMessage = err.message ?: "Sign-up failed.")
                }
            }
        }
    }

    fun signOut() {
        activeUserId = null
        viewModelScope.launch {
            runCatching { supabase.signOut() }
            _uiState.update {
                it.copy(
                    isSignedIn = false,
                    userEmail = "",
                    syncStatus = "Signed out",
                    income = emptyList(),
                    expenses = emptyList(),
                    savingsBuckets = emptyList(),
                    creditors = emptyList()
                )
            }
        }
    }

    fun syncNow() {
        val uid = supabase.currentUserId() ?: return
        viewModelScope.launch { refreshData(uid) }
    }

    private suspend fun syncAllAndSubscribe(userId: String) {
        refreshData(userId)
        runCatching {
            supabase.subscribeRealtime(userId, viewModelScope) {
                refreshData(userId)
            }
        }
    }

    private suspend fun refreshData(userId: String) {
        _uiState.update { it.copy(syncStatus = "Syncing…") }
        runCatching {
            val inc = supabase.fetchIncome(userId).sortedByDescending { it.date }
            val exp = supabase.fetchExpenses(userId).sortedByDescending { it.date }
            val goals = supabase.fetchSavingsGoals(userId)
            val savTxs = supabase.fetchSavingsTransactions(userId)
            val creditors = supabase.fetchCreditors(userId)
            val creditorTxs = supabase.fetchCreditorTransactions(userId)

            val bucketOrder = listOf("personal" to "Personal", "emergency_fund" to "Emergency Fund", "entertainment" to "Entertainment")
            val savingsUi = bucketOrder.map { (key, label) ->
                val goal: SavingsGoalRow? = goals.find { it.bucketKey == key }
                val gid = goal?.id ?: "${userId}_${if (key == "emergency_fund") "emergency" else key}"
                val bal = savTxs.filter { it.goalId == gid }
                    .sumOf { if (it.type == "contribution") it.amount else -it.amount }
                    .coerceAtLeast(0.0)
                val target = goal?.targetAmount ?: 0.0
                SavingsBucketUiItem(
                    bucketKey = key,
                    name = label,
                    goalId = gid,
                    balance = bal,
                    target = target,
                    progressPct = if (target > 0) (bal / target).toFloat().coerceIn(0f, 1f) else 0f
                )
            }

            val creditorUi = creditors.map { c ->
                val txs = creditorTxs.filter { it.creditorId == c.id }
                val added = txs.filter { it.type == "borrowing" }.sumOf { it.amount }
                val repaid = txs.filter { it.type == "repayment" }.sumOf { it.amount }
                val borrowed = (c.originalAmount + added).coerceAtLeast(0.0)
                val rem = (borrowed - repaid).coerceAtLeast(0.0)
                CreditorUiItem(
                    row = c,
                    totalBorrowed = borrowed,
                    totalRepaid = repaid,
                    remaining = rem,
                    progressPct = if (borrowed > 0) (repaid / borrowed).toFloat().coerceIn(0f, 1f) else 1f
                )
            }.sortedByDescending { it.remaining }

            _uiState.update {
                it.copy(
                    income = inc,
                    expenses = exp,
                    savingsBuckets = savingsUi,
                    creditors = creditorUi,
                    syncStatus = "Live Sync Active",
                    errorMessage = null
                )
            }
        }.onFailure { err ->
            _uiState.update {
                it.copy(syncStatus = "Sync Error", errorMessage = err.message ?: "Unable to sync Supabase data.")
            }
        }
    }

    fun addExpense(description: String, amount: Double, category: String, method: String) {
        val uid = supabase.currentUserId() ?: return
        val now = isoNow()
        val today = todayDate()
        val row = ExpenseRow(
            id = "$uid::exp_${System.currentTimeMillis()}_${UUID.randomUUID().toString().take(8)}",
            userId = uid,
            transactionCode = "EXP-${today.replace("-", "")}-${(1000..9999).random()}",
            description = description.trim(),
            amount = amount,
            category = category,
            date = today,
            paymentMethod = method,
            createdAt = now,
            updatedAt = now
        )
        viewModelScope.launch {
            runCatching {
                supabase.upsertExpense(row)
                refreshData(uid)
            }.onFailure { err ->
                _uiState.update { it.copy(errorMessage = err.message) }
            }
        }
    }

    fun addSplitSavingsDeposit(totalAmount: Double, method: String) {
        val uid = supabase.currentUserId() ?: return
        val now = isoNow()
        val today = todayDate()
        val splits = listOf(
            "personal" to 0.50,
            "emergency" to 0.30,
            "entertainment" to 0.20
        )
        viewModelScope.launch {
            runCatching {
                splits.forEach { (suffix, pct) ->
                    val portion = totalAmount * pct
                    if (portion > 0) {
                        val tx = SavingsTransactionRow(
                            id = "$uid::sav_${System.currentTimeMillis()}_${UUID.randomUUID().toString().take(6)}",
                            userId = uid,
                            transactionCode = "SAV-${today.replace("-", "")}-${(1000..9999).random()}",
                            goalId = "${uid}_$suffix",
                            type = "contribution",
                            amount = portion,
                            date = today,
                            paymentMethod = method,
                            notes = "${(pct * 100).toInt()}% unified savings split",
                            createdAt = now,
                            updatedAt = now
                        )
                        supabase.upsertSavingsTransaction(tx)
                    }
                }
                refreshData(uid)
                _uiState.update { it.copy(infoMessage = "Split deposit synced (50/30/20).") }
            }.onFailure { err ->
                _uiState.update { it.copy(errorMessage = err.message) }
            }
        }
    }

    fun addCreditor(name: String, category: String, amount: Double, dueDate: String) {
        val uid = supabase.currentUserId() ?: return
        val now = isoNow()
        val today = todayDate()
        val row = CreditorRow(
            id = "$uid::crd_${System.currentTimeMillis()}_${UUID.randomUUID().toString().take(8)}",
            userId = uid,
            creditorCode = "CRD-${today.replace("-", "")}-${(1000..9999).random()}",
            name = name.trim(),
            category = category,
            originalAmount = amount,
            dueDate = dueDate.trim(),
            createdAt = now,
            updatedAt = now
        )
        viewModelScope.launch {
            runCatching {
                supabase.upsertCreditor(row)
                refreshData(uid)
            }.onFailure { err ->
                _uiState.update { it.copy(errorMessage = err.message) }
            }
        }
    }

    fun recordCreditorRepayment(creditor: CreditorRow, amount: Double, method: String, alsoLogExpense: Boolean) {
        val uid = supabase.currentUserId() ?: return
        val now = isoNow()
        val today = todayDate()
        viewModelScope.launch {
            runCatching {
                var linkedExpId = ""
                if (alsoLogExpense) {
                    val exp = ExpenseRow(
                        id = "$uid::exp_${System.currentTimeMillis()}_${UUID.randomUUID().toString().take(8)}",
                        userId = uid,
                        transactionCode = "EXP-${today.replace("-", "")}-${(1000..9999).random()}",
                        description = "Debt repayment — ${creditor.name}",
                        amount = amount,
                        category = "Debt Repayment",
                        date = today,
                        paymentMethod = method,
                        notes = "Creditor ${creditor.creditorCode}",
                        createdAt = now,
                        updatedAt = now
                    )
                    supabase.upsertExpense(exp)
                    linkedExpId = exp.id
                }
                val tx = CreditorTransactionRow(
                    id = "$uid::crp_${System.currentTimeMillis()}_${UUID.randomUUID().toString().take(8)}",
                    userId = uid,
                    transactionCode = "CRP-${today.replace("-", "")}-${(1000..9999).random()}",
                    creditorId = creditor.id,
                    type = "repayment",
                    amount = amount,
                    date = today,
                    paymentMethod = method,
                    linkedExpenseId = linkedExpId,
                    createdAt = now,
                    updatedAt = now
                )
                supabase.upsertCreditorTransaction(tx)
                refreshData(uid)
            }.onFailure { err ->
                _uiState.update { it.copy(errorMessage = err.message) }
            }
        }
    }

    fun deleteCreditor(id: String) {
        val uid = supabase.currentUserId() ?: return
        viewModelScope.launch {
            runCatching {
                supabase.deleteCreditor(uid, id)
                refreshData(uid)
            }.onFailure { err ->
                _uiState.update { it.copy(errorMessage = err.message) }
            }
        }
    }

    private fun todayDate(): String =
        SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())

    private fun isoNow(): String =
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US).format(Date())
}
