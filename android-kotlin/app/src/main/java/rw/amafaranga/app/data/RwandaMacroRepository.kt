package rw.amafaranga.app.data

import io.ktor.client.HttpClient
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.client.request.get
import io.ktor.client.statement.bodyAsText
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.flow
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class RwandaMacroRepository {
    private val http = HttpClient(OkHttp) {
        expectSuccess = false
    }
    private val json = Json { ignoreUnknownKeys = true }

    companion object {
        private const val BNR_UPDATES_URL = "https://www.bnr.rw/updates"
        private const val BNR_USD_URL = "https://www.bnr.rw/usd"
        private const val BNR_EUR_URL = "https://www.bnr.rw/eur"
        private const val BNR_KES_URL = "https://www.bnr.rw/kes"
        private const val POLL_INTERVAL_MS = 30_000L
    }

    fun observeLiveMacro(): Flow<RwandaMacroSnapshot> = flow {
        var lastGood = RwandaMacroSnapshot()
        while (true) {
            val fresh = runCatching { fetchSnapshot() }.getOrNull()
            if (fresh != null) {
                lastGood = fresh
                emit(fresh)
            } else {
                emit(lastGood.copy(isLive = false))
            }
            delay(POLL_INTERVAL_MS)
        }
    }

    suspend fun fetchSnapshot(): RwandaMacroSnapshot {
        val updatesRaw = http.get(BNR_UPDATES_URL).bodyAsText()
        val updatesArr = json.parseToJsonElement(updatesRaw).jsonArray
        val firstUpdate = updatesArr.firstOrNull()?.jsonObject

        val cbr = firstUpdate?.get("central_bank_rate")?.jsonPrimitive?.content?.toDoubleOrNull()
        val inf = firstUpdate?.get("inflation_rate")?.jsonPrimitive?.content?.toDoubleOrNull()
        val cbrMonth = firstUpdate?.get("central_bank_month")?.jsonPrimitive?.content
            ?.replace("-", " ").orEmpty()
        val infMonth = firstUpdate?.get("inflation_month")?.jsonPrimitive?.content
            ?.replace("-", " ").orEmpty()

        val fxList = listOfNotNull(
            fetchFx(BNR_USD_URL, "USD"),
            fetchFx(BNR_EUR_URL, "EUR"),
            fetchFx(BNR_KES_URL, "KES")
        )

        val timeFmt = SimpleDateFormat("HH:mm:ss", Locale.getDefault())
        return RwandaMacroSnapshot(
            inflationRate = inf,
            inflationMonth = infMonth,
            centralBankRate = cbr,
            centralBankMonth = cbrMonth,
            fxRates = fxList,
            lastUpdatedLabel = timeFmt.format(Date()),
            isLive = true
        )
    }

    private suspend fun fetchFx(url: String, code: String): BnrFxSnapshot? {
        return runCatching {
            val raw = http.get(url).bodyAsText()
            val obj = json.parseToJsonElement(raw).jsonArray.firstOrNull()?.jsonObject ?: return null
            val avg = obj["average_rate"]?.jsonPrimitive?.content?.toDoubleOrNull() ?: return null
            val buy = obj["buying_rate"]?.jsonPrimitive?.content?.toDoubleOrNull() ?: avg
            val sell = obj["selling_rate"]?.jsonPrimitive?.content?.toDoubleOrNull() ?: avg
            BnrFxSnapshot(
                currency = obj["currency_name"]?.jsonPrimitive?.content ?: code,
                average = avg,
                buying = buy,
                selling = sell
            )
        }.getOrNull()
    }
}
