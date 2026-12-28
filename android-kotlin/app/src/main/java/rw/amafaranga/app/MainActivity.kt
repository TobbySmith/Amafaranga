package rw.amafaranga.app

import android.os.Bundle
import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.biometric.BiometricManager
import androidx.biometric.BiometricPrompt
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AccountBalanceWallet
import androidx.compose.material.icons.filled.Dashboard
import androidx.compose.material.icons.filled.Fingerprint
import androidx.compose.material.icons.filled.Savings
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.fragment.app.FragmentActivity
import rw.amafaranga.app.ui.AmafarangaViewModel
import rw.amafaranga.app.ui.AuthScreen
import rw.amafaranga.app.ui.CreditorsTab
import rw.amafaranga.app.ui.DashboardTab
import rw.amafaranga.app.ui.SavingsTab
import rw.amafaranga.app.ui.SettingsTab
import rw.amafaranga.app.ui.theme.AmafarangaTheme
import rw.amafaranga.app.ui.theme.GoldPrimary
import rw.amafaranga.app.ui.theme.MutedText
import rw.amafaranga.app.ui.theme.ObsidianBg
import rw.amafaranga.app.ui.theme.SurfaceCard

class MainActivity : FragmentActivity() {
    private val viewModel: AmafarangaViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val needsLockInitially = viewModel.configStore.biometricLockEnabled && canUseBiometrics()

        setContent {
            AmafarangaTheme {
                val state by viewModel.uiState.collectAsState()
                var unlocked by remember { mutableStateOf(!needsLockInitially) }
                var selectedTab by remember { mutableIntStateOf(0) }

                if (!unlocked) {
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(ObsidianBg)
                            .padding(24.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(16.dp)
                        ) {
                            Icon(Icons.Default.Fingerprint, contentDescription = null, tint = GoldPrimary)
                            Text("Amafaranga Locked", color = Color.White, fontWeight = FontWeight.Bold)
                            Button(
                                onClick = {
                                    promptBiometric { ok ->
                                        if (ok) unlocked = true
                                    }
                                },
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = GoldPrimary,
                                    contentColor = Color.Black
                                )
                            ) {
                                Text("Unlock with Biometrics", fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                    return@AmafarangaTheme
                }

                if (!state.isSignedIn) {
                    AuthScreen(
                        state = state,
                        onSaveConfig = viewModel::saveSupabaseConfig,
                        onSignIn = viewModel::signIn,
                        onSignUp = viewModel::signUp
                    )
                    return@AmafarangaTheme
                }

                Scaffold(
                    containerColor = ObsidianBg,
                    bottomBar = {
                        NavigationBar(containerColor = SurfaceCard) {
                            val items = listOf(
                                Triple(0, "Overview", Icons.Default.Dashboard),
                                Triple(1, "Savings", Icons.Default.Savings),
                                Triple(2, "Creditors", Icons.Default.AccountBalanceWallet),
                                Triple(3, "Settings", Icons.Default.Settings)
                            )
                            items.forEach { (idx, label, icon) ->
                                NavigationBarItem(
                                    selected = selectedTab == idx,
                                    onClick = { selectedTab = idx },
                                    icon = { Icon(icon, contentDescription = label) },
                                    label = { Text(label) },
                                    colors = NavigationBarItemDefaults.colors(
                                        selectedIconColor = Color.Black,
                                        selectedTextColor = GoldPrimary,
                                        indicatorColor = GoldPrimary,
                                        unselectedIconColor = MutedText,
                                        unselectedTextColor = MutedText
                                    )
                                )
                            }
                        }
                    }
                ) { innerPadding ->
                    Box(modifier = Modifier.padding(innerPadding)) {
                        when (selectedTab) {
                            0 -> DashboardTab(
                                state = state,
                                onRefresh = viewModel::syncNow,
                                onAddExpense = viewModel::addExpense
                            )
                            1 -> SavingsTab(
                                state = state,
                                onSplitDeposit = viewModel::addSplitSavingsDeposit
                            )
                            2 -> CreditorsTab(
                                state = state,
                                onAddCreditor = viewModel::addCreditor,
                                onPayCreditor = { item, amount, method, alsoLogExpense ->
                                    viewModel.recordCreditorRepayment(item.row, amount, method, alsoLogExpense)
                                }
                            )
                            else -> SettingsTab(
                                state = state,
                                onToggleBiometric = viewModel::setBiometricEnabled,
                                onSignOut = viewModel::signOut,
                                onSyncNow = viewModel::syncNow
                            )
                        }
                    }
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        viewModel.syncNow()
    }

    private fun canUseBiometrics(): Boolean {
        val manager = BiometricManager.from(this)
        return manager.canAuthenticate(
            BiometricManager.Authenticators.BIOMETRIC_STRONG or
                BiometricManager.Authenticators.DEVICE_CREDENTIAL
        ) == BiometricManager.BIOMETRIC_SUCCESS
    }

    private fun promptBiometric(onResult: (Boolean) -> Unit) {
        val executor = ContextCompat.getMainExecutor(this)
        val prompt = BiometricPrompt(
            this,
            executor,
            object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) {
                    onResult(true)
                }

                override fun onAuthenticationError(errorCode: Int, errString: CharSequence) {
                    onResult(false)
                }

                override fun onAuthenticationFailed() {
                    // Wait for retry
                }
            }
        )
        val info = BiometricPrompt.PromptInfo.Builder()
            .setTitle("Unlock Amafaranga")
            .setSubtitle("Verify your identity to access your finances")
            .setAllowedAuthenticators(
                BiometricManager.Authenticators.BIOMETRIC_STRONG or
                    BiometricManager.Authenticators.DEVICE_CREDENTIAL
            )
            .build()
        prompt.authenticate(info)
    }
}
