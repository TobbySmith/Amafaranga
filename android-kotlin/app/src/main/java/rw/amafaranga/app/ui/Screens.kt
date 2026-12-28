package rw.amafaranga.app.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.filled.Fingerprint
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import rw.amafaranga.app.data.CreditorUiItem
import rw.amafaranga.app.ui.theme.BorderGold
import rw.amafaranga.app.ui.theme.GoldLight
import rw.amafaranga.app.ui.theme.GoldPrimary
import rw.amafaranga.app.ui.theme.MutedText
import rw.amafaranga.app.ui.theme.ObsidianBg
import rw.amafaranga.app.ui.theme.SurfaceCard
import rw.amafaranga.app.ui.theme.SurfaceElevated
import java.text.NumberFormat
import java.util.Locale

private fun fmtRwf(amount: Double): String {
    val nf = NumberFormat.getNumberInstance(Locale.US)
    nf.maximumFractionDigits = 0
    return "RWF ${nf.format(amount)}"
}

@Composable
fun AuthScreen(
    state: AmafarangaUiState,
    onSaveConfig: (String, String) -> Unit,
    onSignIn: (String, String) -> Unit,
    onSignUp: (String, String) -> Unit
) {
    var url by remember(state.supabaseUrl) { mutableStateOf(state.supabaseUrl) }
    var anonKey by remember(state.supabaseAnonKey) { mutableStateOf(state.supabaseAnonKey) }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var showConfig by remember { mutableStateOf(!state.isConfigured) }

    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg)
            .padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            Spacer(Modifier.height(24.dp))
            Text(
                text = "Amafaranga",
                fontSize = 30.sp,
                fontWeight = FontWeight.Bold,
                color = Color.White
            )
            Text(
                text = "Real-time Supabase Finance & Rwanda Macro Monitor",
                fontSize = 13.sp,
                color = GoldPrimary
            )
        }

        if (state.errorMessage != null) {
            item {
                Card(
                    colors = CardDefaults.cardColors(containerColor = SurfaceElevated),
                    border = BorderStroke(1.dp, GoldPrimary)
                ) {
                    Text(
                        text = state.errorMessage,
                        color = GoldLight,
                        fontSize = 12.sp,
                        modifier = Modifier.padding(12.dp)
                    )
                }
            }
        }

        if (state.infoMessage != null) {
            item {
                Card(
                    colors = CardDefaults.cardColors(containerColor = SurfaceElevated),
                    border = BorderStroke(1.dp, BorderGold)
                ) {
                    Text(
                        text = state.infoMessage,
                        color = Color.White,
                        fontSize = 12.sp,
                        modifier = Modifier.padding(12.dp)
                    )
                }
            }
        }

        item {
            Card(
                colors = CardDefaults.cardColors(containerColor = SurfaceCard),
                border = BorderStroke(1.dp, BorderGold),
                shape = RoundedCornerShape(20.dp)
            ) {
                Column(
                    modifier = Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = if (state.isConfigured) "Sign In to Cloud Sync" else "Connect Supabase Project",
                            fontWeight = FontWeight.SemiBold,
                            color = Color.White
                        )
                        TextButton(onClick = { showConfig = !showConfig }) {
                            Text(if (showConfig) "Hide Config" else "Project Config", color = GoldPrimary, fontSize = 12.sp)
                        }
                    }

                    if (showConfig) {
                        OutlinedTextField(
                            value = url,
                            onValueChange = { url = it },
                            label = { Text("Supabase URL (https://...)") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        OutlinedTextField(
                            value = anonKey,
                            onValueChange = { anonKey = it },
                            label = { Text("Supabase Anon Key") },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                        OutlinedButton(
                            onClick = { onSaveConfig(url, anonKey) },
                            border = BorderStroke(1.dp, GoldPrimary),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("Save Connection", color = GoldPrimary)
                        }
                    }

                    OutlinedTextField(
                        value = email,
                        onValueChange = { email = it },
                        label = { Text("Email") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = password,
                        onValueChange = { password = it },
                        label = { Text("Password") },
                        singleLine = true,
                        visualTransformation = PasswordVisualTransformation(),
                        modifier = Modifier.fillMaxWidth()
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(10.dp)
                    ) {
                        Button(
                            onClick = { onSignIn(email, password) },
                            enabled = state.isConfigured,
                            colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary, contentColor = Color.Black),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text("Sign In", fontWeight = FontWeight.Bold)
                        }
                        OutlinedButton(
                            onClick = { onSignUp(email, password) },
                            enabled = state.isConfigured,
                            border = BorderStroke(1.dp, BorderGold),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text("Create Account", color = Color.White)
                        }
                    }
                }
            }
        }

        // Live Rwanda Macro preview even before sign-in
        item { RwandaMacroCard(state) }
    }
}

@Composable
fun RwandaMacroCard(state: AmafarangaUiState) {
    val m = state.macro
    Card(
        colors = CardDefaults.cardColors(containerColor = SurfaceCard),
        border = BorderStroke(1.dp, BorderGold),
        shape = RoundedCornerShape(20.dp),
        modifier = Modifier.fillMaxWidth()
    ) {
        Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = if (m.isLive) "LIVE · RWANDA INFLATION & BNR" else "RWANDA MACRO FEED",
                    fontSize = 11.sp,
                    fontWeight = FontWeight.Bold,
                    color = GoldPrimary
                )
                if (m.lastUpdatedLabel.isNotBlank()) {
                    Text(m.lastUpdatedLabel, fontSize = 11.sp, color = MutedText, fontFamily = FontFamily.Monospace)
                }
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Column {
                    Text("CPI Inflation (YoY)", fontSize = 11.sp, color = MutedText)
                    Text(
                        text = m.inflationRate?.let { String.format(Locale.US, "%.1f%%", it) } ?: "—",
                        fontSize = 24.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                        color = Color.White
                    )
                    if (m.inflationMonth.isNotBlank()) {
                        Text(m.inflationMonth, fontSize = 10.sp, color = MutedText)
                    }
                }
                Column(horizontalAlignment = Alignment.End) {
                    Text("BNR Policy Rate", fontSize = 11.sp, color = MutedText)
                    Text(
                        text = m.centralBankRate?.let { String.format(Locale.US, "%.2f%%", it) } ?: "—",
                        fontSize = 24.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace,
                        color = GoldPrimary
                    )
                    if (m.centralBankMonth.isNotBlank()) {
                        Text(m.centralBankMonth, fontSize = 10.sp, color = MutedText)
                    }
                }
            }
            if (m.fxRates.isNotEmpty()) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    m.fxRates.forEach { fx ->
                        Card(
                            colors = CardDefaults.cardColors(containerColor = SurfaceElevated),
                            border = BorderStroke(1.dp, BorderGold),
                            modifier = Modifier.weight(1f)
                        ) {
                            Column(modifier = Modifier.padding(8.dp)) {
                                Text("${fx.currency}/RWF", fontSize = 10.sp, color = GoldPrimary, fontWeight = FontWeight.SemiBold)
                                Text(
                                    text = String.format(Locale.US, "%.2f", fx.average),
                                    fontSize = 12.sp,
                                    color = Color.White,
                                    fontFamily = FontFamily.Monospace,
                                    fontWeight = FontWeight.Bold
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun DashboardTab(
    state: AmafarangaUiState,
    onRefresh: () -> Unit,
    onAddExpense: (String, Double, String, String) -> Unit
) {
    var addDialogOpen by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Card(
                colors = CardDefaults.cardColors(containerColor = SurfaceCard),
                border = BorderStroke(1.dp, GoldPrimary),
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("Remaining Balance", color = GoldPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                        IconButton(onClick = onRefresh) {
                            Icon(Icons.Default.Refresh, contentDescription = "Sync now", tint = GoldPrimary)
                        }
                    }
                    Text(
                        text = fmtRwf(state.remainingBalance),
                        color = Color.White,
                        fontSize = 28.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace
                    )
                    Text(
                        text = "Sync: ${state.syncStatus}",
                        color = MutedText,
                        fontSize = 11.sp
                    )
                    Spacer(Modifier.height(6.dp))
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column {
                            Text("Income", fontSize = 11.sp, color = MutedText)
                            Text(fmtRwf(state.totalIncome), fontSize = 13.sp, color = GoldLight, fontFamily = FontFamily.Monospace)
                        }
                        Column {
                            Text("Expenses", fontSize = 11.sp, color = MutedText)
                            Text(fmtRwf(state.totalExpenses), fontSize = 13.sp, color = Color.White, fontFamily = FontFamily.Monospace)
                        }
                        Column(horizontalAlignment = Alignment.End) {
                            Text("Debt Owed", fontSize = 11.sp, color = MutedText)
                            Text(fmtRwf(state.totalDebtOwed), fontSize = 13.sp, color = GoldPrimary, fontFamily = FontFamily.Monospace)
                        }
                    }
                }
            }
        }

        item { RwandaMacroCard(state) }

        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text("Recent Expenses", color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 16.sp)
                Button(
                    onClick = { addDialogOpen = true },
                    colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary, contentColor = Color.Black)
                ) {
                    Icon(Icons.Default.Add, contentDescription = null)
                    Spacer(Modifier.width(4.dp))
                    Text("Log", fontWeight = FontWeight.Bold)
                }
            }
        }

        items(state.expenses.take(15), key = { it.id }) { exp ->
            Card(
                colors = CardDefaults.cardColors(containerColor = SurfaceCard),
                border = BorderStroke(1.dp, BorderGold),
                modifier = Modifier.fillMaxWidth()
            ) {
                Row(
                    modifier = Modifier.padding(14.dp).fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(exp.description, color = Color.White, fontWeight = FontWeight.Medium)
                        Text("${exp.category} · ${exp.date} · ${exp.paymentMethod}", color = MutedText, fontSize = 11.sp)
                    }
                    Text("-${fmtRwf(exp.amount)}", color = Color.White, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    }

    if (addDialogOpen) {
        val defaultCategories = listOf(
            "Food", "Transport", "Rent", "Electricity", "Internet", "Airtime",
            "Education", "Family Support", "Healthcare", "Personal Expenses",
            "Entertainment", "Shopping", "Emergency Fund", "Savings",
            "Other Expenses", "Debt Repayment"
        )
        val availableCategories = remember(state.expenses) {
            (defaultCategories + state.expenses.map { it.category }.filter { it.isNotBlank() }).distinct()
        }
        val paymentMethods = listOf("MTN MoMo", "Cash", "Airtel Money", "Bank", "Card", "Other")
        var desc by remember { mutableStateOf("") }
        var amount by remember { mutableStateOf("") }
        var category by remember { mutableStateOf(availableCategories.first()) }
        var categoryMenuOpen by remember { mutableStateOf(false) }
        var method by remember { mutableStateOf(paymentMethods.first()) }
        var methodMenuOpen by remember { mutableStateOf(false) }
        AlertDialog(
            onDismissRequest = { addDialogOpen = false },
            containerColor = SurfaceCard,
            title = { Text("Add Expense", color = Color.White) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(value = desc, onValueChange = { desc = it }, label = { Text("Description") }, singleLine = true)
                    OutlinedTextField(
                        value = amount,
                        onValueChange = { amount = it },
                        label = { Text("Amount (RWF)") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal)
                    )
                    Box(modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(
                            onClick = { categoryMenuOpen = true },
                            border = BorderStroke(1.dp, BorderGold),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("Category: $category", color = Color.White, fontSize = 13.sp)
                                Icon(Icons.Default.ArrowDropDown, contentDescription = null, tint = GoldPrimary)
                            }
                        }
                        DropdownMenu(
                            expanded = categoryMenuOpen,
                            onDismissRequest = { categoryMenuOpen = false }
                        ) {
                            availableCategories.forEach { cat ->
                                DropdownMenuItem(
                                    text = { Text(cat) },
                                    onClick = {
                                        category = cat
                                        categoryMenuOpen = false
                                    }
                                )
                            }
                        }
                    }
                    Box(modifier = Modifier.fillMaxWidth()) {
                        OutlinedButton(
                            onClick = { methodMenuOpen = true },
                            border = BorderStroke(1.dp, BorderGold),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("Method: $method", color = Color.White, fontSize = 13.sp)
                                Icon(Icons.Default.ArrowDropDown, contentDescription = null, tint = GoldPrimary)
                            }
                        }
                        DropdownMenu(
                            expanded = methodMenuOpen,
                            onDismissRequest = { methodMenuOpen = false }
                        ) {
                            paymentMethods.forEach { pm ->
                                DropdownMenuItem(
                                    text = { Text(pm) },
                                    onClick = {
                                        method = pm
                                        methodMenuOpen = false
                                    }
                                )
                            }
                        }
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        val amt = amount.toDoubleOrNull() ?: 0.0
                        if (desc.isNotBlank() && amt > 0) {
                            onAddExpense(desc, amt, category.ifBlank { "Other Expenses" }, method)
                            addDialogOpen = false
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary, contentColor = Color.Black)
                ) { Text("Save") }
            },
            dismissButton = {
                TextButton(onClick = { addDialogOpen = false }) { Text("Cancel", color = MutedText) }
            }
        )
    }
}

@Composable
fun SavingsTab(
    state: AmafarangaUiState,
    onSplitDeposit: (Double, String) -> Unit
) {
    var depositOpen by remember { mutableStateOf(false) }

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Card(
                colors = CardDefaults.cardColors(containerColor = SurfaceCard),
                border = BorderStroke(1.dp, GoldPrimary),
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Total Unified Savings", color = GoldPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    Text(
                        fmtRwf(state.totalSavings),
                        color = Color.White,
                        fontSize = 28.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace
                    )
                    Text("Split across Personal (50%), Emergency Fund (30%) & Entertainment (20%)", color = MutedText, fontSize = 12.sp)
                    Button(
                        onClick = { depositOpen = true },
                        colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary, contentColor = Color.Black)
                    ) {
                        Text("Deposit & Auto-Split", fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        items(state.savingsBuckets, key = { it.bucketKey }) { b ->
            Card(
                colors = CardDefaults.cardColors(containerColor = SurfaceCard),
                border = BorderStroke(1.dp, BorderGold),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Text(b.name, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 16.sp)
                        Text(fmtRwf(b.balance), color = GoldPrimary, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold)
                    }
                    LinearProgressIndicator(
                        progress = { b.progressPct },
                        color = GoldPrimary,
                        trackColor = SurfaceElevated,
                        modifier = Modifier.fillMaxWidth().height(8.dp)
                    )
                    Text(
                        text = if (b.target > 0) "Target: ${fmtRwf(b.target)} (${(b.progressPct * 100).toInt()}%)" else "No target set",
                        fontSize = 11.sp,
                        color = MutedText
                    )
                }
            }
        }
    }

    if (depositOpen) {
        var amount by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { depositOpen = false },
            containerColor = SurfaceCard,
            title = { Text("Deposit to Unified Savings", color = Color.White) },
            text = {
                OutlinedTextField(
                    value = amount,
                    onValueChange = { amount = it },
                    label = { Text("Total Amount (RWF)") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal)
                )
            },
            confirmButton = {
                Button(
                    onClick = {
                        val amt = amount.toDoubleOrNull() ?: 0.0
                        if (amt > 0) {
                            onSplitDeposit(amt, "MTN MoMo")
                            depositOpen = false
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary, contentColor = Color.Black)
                ) { Text("Split & Sync") }
            },
            dismissButton = {
                TextButton(onClick = { depositOpen = false }) { Text("Cancel", color = MutedText) }
            }
        )
    }
}

@Composable
fun CreditorsTab(
    state: AmafarangaUiState,
    onAddCreditor: (String, String, Double, String) -> Unit,
    onPayCreditor: (CreditorUiItem, Double, String, Boolean) -> Unit
) {
    var addOpen by remember { mutableStateOf(false) }
    var payTarget by remember { mutableStateOf<CreditorUiItem?>(null) }

    LazyColumn(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Card(
                colors = CardDefaults.cardColors(containerColor = SurfaceCard),
                border = BorderStroke(1.dp, GoldPrimary),
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Total Remaining Debt Owed", color = GoldPrimary, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                    Text(
                        fmtRwf(state.totalDebtOwed),
                        color = Color.White,
                        fontSize = 28.sp,
                        fontWeight = FontWeight.Bold,
                        fontFamily = FontFamily.Monospace
                    )
                    Button(
                        onClick = { addOpen = true },
                        colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary, contentColor = Color.Black)
                    ) {
                        Icon(Icons.Default.Add, contentDescription = null)
                        Spacer(Modifier.width(4.dp))
                        Text("Add Creditor", fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        items(state.creditors, key = { it.row.id }) { item ->
            Card(
                colors = CardDefaults.cardColors(containerColor = SurfaceCard),
                border = BorderStroke(1.dp, BorderGold),
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(item.row.name, color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 16.sp)
                            Text("${item.row.category} · Due ${item.row.dueDate.ifBlank { "—" }}", color = MutedText, fontSize = 11.sp)
                        }
                        Text(fmtRwf(item.remaining), color = GoldLight, fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold)
                    }
                    LinearProgressIndicator(
                        progress = { item.progressPct },
                        color = GoldPrimary,
                        trackColor = SurfaceElevated,
                        modifier = Modifier.fillMaxWidth().height(7.dp)
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("Paid ${fmtRwf(item.totalRepaid)} / ${fmtRwf(item.totalBorrowed)}", fontSize = 11.sp, color = MutedText)
                        if (item.remaining > 0) {
                            OutlinedButton(
                                onClick = { payTarget = item },
                                border = BorderStroke(1.dp, GoldPrimary)
                            ) {
                                Text("Pay Debt", color = GoldPrimary, fontSize = 12.sp)
                            }
                        }
                    }
                }
            }
        }
    }

    if (addOpen) {
        var name by remember { mutableStateOf("") }
        var category by remember { mutableStateOf("Bank Loan") }
        var amount by remember { mutableStateOf("") }
        var due by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { addOpen = false },
            containerColor = SurfaceCard,
            title = { Text("Add Creditor", color = Color.White) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Creditor Name") }, singleLine = true)
                    OutlinedTextField(value = category, onValueChange = { category = it }, label = { Text("Category") }, singleLine = true)
                    OutlinedTextField(
                        value = amount,
                        onValueChange = { amount = it },
                        label = { Text("Initial Amount (RWF)") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal)
                    )
                    OutlinedTextField(value = due, onValueChange = { due = it }, label = { Text("Due Date (YYYY-MM-DD)") }, singleLine = true)
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        val amt = amount.toDoubleOrNull() ?: 0.0
                        if (name.isNotBlank() && amt >= 0) {
                            onAddCreditor(name, category.ifBlank { "Other" }, amt, due)
                            addOpen = false
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary, contentColor = Color.Black)
                ) { Text("Save") }
            },
            dismissButton = { TextButton(onClick = { addOpen = false }) { Text("Cancel", color = MutedText) } }
        )
    }

    payTarget?.let { target ->
        var amount by remember { mutableStateOf("") }
        var alsoExpense by remember { mutableStateOf(true) }
        AlertDialog(
            onDismissRequest = { payTarget = null },
            containerColor = SurfaceCard,
            title = { Text("Pay ${target.row.name}", color = Color.White) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        value = amount,
                        onValueChange = { amount = it },
                        label = { Text("Repayment Amount (RWF)") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal)
                    )
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Checkbox(
                            checked = alsoExpense,
                            onCheckedChange = { alsoExpense = it },
                            colors = CheckboxDefaults.colors(checkedColor = GoldPrimary, checkmarkColor = Color.Black)
                        )
                        Text("Log in monthly expenses", color = Color.White, fontSize = 12.sp)
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        val amt = amount.toDoubleOrNull() ?: 0.0
                        if (amt > 0) {
                            onPayCreditor(target, amt, "MTN MoMo", alsoExpense)
                            payTarget = null
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary, contentColor = Color.Black)
                ) { Text("Confirm") }
            },
            dismissButton = { TextButton(onClick = { payTarget = null }) { Text("Cancel", color = MutedText) } }
        )
    }
}

@Composable
fun SettingsTab(
    state: AmafarangaUiState,
    onToggleBiometric: (Boolean) -> Unit,
    onSignOut: () -> Unit,
    onSyncNow: () -> Unit
) {
    Column(
        modifier = Modifier.fillMaxSize().padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Card(
            colors = CardDefaults.cardColors(containerColor = SurfaceCard),
            border = BorderStroke(1.dp, BorderGold),
            modifier = Modifier.fillMaxWidth()
        ) {
            Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("Supabase Cloud Sync", color = GoldPrimary, fontWeight = FontWeight.Bold)
                Text(state.userEmail.ifBlank { "Connected" }, color = Color.White)
                Text("Status: ${state.syncStatus}", color = MutedText, fontSize = 12.sp)
                Spacer(Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Button(
                        onClick = onSyncNow,
                        colors = ButtonDefaults.buttonColors(containerColor = GoldPrimary, contentColor = Color.Black)
                    ) { Text("Sync Now") }
                    OutlinedButton(
                        onClick = onSignOut,
                        border = BorderStroke(1.dp, BorderGold)
                    ) { Text("Sign Out", color = Color.White) }
                }
            }
        }

        Card(
            colors = CardDefaults.cardColors(containerColor = SurfaceCard),
            border = BorderStroke(1.dp, BorderGold),
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(
                modifier = Modifier.padding(16.dp).fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Icon(Icons.Default.Fingerprint, contentDescription = null, tint = GoldPrimary)
                    Column {
                        Text("Biometric App Lock", color = Color.White, fontWeight = FontWeight.SemiBold)
                        Text("Require Fingerprint or Face Unlock on launch", color = MutedText, fontSize = 11.sp)
                    }
                }
                Switch(
                    checked = state.biometricEnabled,
                    onCheckedChange = onToggleBiometric,
                    colors = SwitchDefaults.colors(checkedThumbColor = Color.Black, checkedTrackColor = GoldPrimary)
                )
            }
        }
    }
}
