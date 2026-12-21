package rw.amafaranga.app.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class SalaryConfigRow(
    val id: String,
    @SerialName("user_id") val userId: String,
    @SerialName("month_key") val monthKey: String,
    @SerialName("expected_salary") val expectedSalary: Double = 0.0,
    @SerialName("pay_day") val payDay: Int = 25,
    val notes: String = "",
    @SerialName("updated_at") val updatedAt: String = ""
)

@Serializable
data class IncomeRow(
    val id: String,
    @SerialName("user_id") val userId: String,
    @SerialName("transaction_code") val transactionCode: String,
    val description: String,
    val amount: Double,
    val category: String,
    val date: String,
    @SerialName("payment_method") val paymentMethod: String,
    val notes: String = "",
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("updated_at") val updatedAt: String = ""
)

@Serializable
data class ExpenseRow(
    val id: String,
    @SerialName("user_id") val userId: String,
    @SerialName("transaction_code") val transactionCode: String,
    val description: String,
    val amount: Double,
    val category: String,
    val date: String,
    @SerialName("payment_method") val paymentMethod: String,
    val notes: String = "",
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("updated_at") val updatedAt: String = ""
)

@Serializable
data class SavingsGoalRow(
    val id: String,
    @SerialName("user_id") val userId: String,
    @SerialName("bucket_key") val bucketKey: String, // personal | emergency_fund | entertainment
    val name: String,
    @SerialName("target_amount") val targetAmount: Double = 0.0,
    @SerialName("planned_monthly_contribution") val plannedMonthlyContribution: Double = 0.0,
    @SerialName("contribution_type") val contributionType: String = "fixed",
    val notes: String = "",
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("updated_at") val updatedAt: String = ""
)

@Serializable
data class SavingsTransactionRow(
    val id: String,
    @SerialName("user_id") val userId: String,
    @SerialName("transaction_code") val transactionCode: String,
    @SerialName("goal_id") val goalId: String,
    val type: String, // contribution | withdrawal
    val amount: Double,
    val date: String,
    @SerialName("payment_method") val paymentMethod: String,
    val notes: String = "",
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("updated_at") val updatedAt: String = ""
)

@Serializable
data class CreditorRow(
    val id: String,
    @SerialName("user_id") val userId: String,
    @SerialName("creditor_code") val creditorCode: String,
    val name: String,
    val category: String,
    val contact: String = "",
    @SerialName("original_amount") val originalAmount: Double = 0.0,
    @SerialName("interest_rate") val interestRate: Double = 0.0,
    @SerialName("due_date") val dueDate: String = "",
    val notes: String = "",
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("updated_at") val updatedAt: String = ""
)

@Serializable
data class CreditorTransactionRow(
    val id: String,
    @SerialName("user_id") val userId: String,
    @SerialName("transaction_code") val transactionCode: String,
    @SerialName("creditor_id") val creditorId: String,
    val type: String, // repayment | borrowing
    val amount: Double,
    val date: String,
    @SerialName("payment_method") val paymentMethod: String,
    @SerialName("linked_expense_id") val linkedExpenseId: String = "",
    val notes: String = "",
    @SerialName("created_at") val createdAt: String = "",
    @SerialName("updated_at") val updatedAt: String = ""
)

data class BnrFxSnapshot(
    val currency: String,
    val average: Double,
    val buying: Double,
    val selling: Double
)

data class RwandaMacroSnapshot(
    val inflationRate: Double? = null,
    val inflationMonth: String = "",
    val centralBankRate: Double? = null,
    val centralBankMonth: String = "",
    val fxRates: List<BnrFxSnapshot> = emptyList(),
    val lastUpdatedLabel: String = "",
    val isLive: Boolean = false
)

data class CreditorUiItem(
    val row: CreditorRow,
    val totalBorrowed: Double,
    val totalRepaid: Double,
    val remaining: Double,
    val progressPct: Float
)

data class SavingsBucketUiItem(
    val bucketKey: String,
    val name: String,
    val goalId: String,
    val balance: Double,
    val target: Double,
    val progressPct: Float
)
