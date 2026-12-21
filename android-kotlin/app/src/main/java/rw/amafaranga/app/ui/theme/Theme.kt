package rw.amafaranga.app.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val GoldPrimary = Color(0xFFD4AF37)
val GoldLight = Color(0xFFF3D675)
val GoldDark = Color(0xFF96771B)
val ObsidianBg = Color(0xFF000000)
val SurfaceCard = Color(0xFF0D0B06)
val SurfaceElevated = Color(0xFF17140A)
val BorderGold = Color(0x4DD4AF37)
val WarmWhite = Color(0xFFFFFDF7)
val MutedText = Color(0xFFA3A3A3)

private val AmafarangaDarkColors = darkColorScheme(
    primary = GoldPrimary,
    onPrimary = Color.Black,
    secondary = GoldLight,
    onSecondary = Color.Black,
    background = ObsidianBg,
    onBackground = Color.White,
    surface = SurfaceCard,
    onSurface = Color.White,
    surfaceVariant = SurfaceElevated,
    onSurfaceVariant = MutedText,
    outline = BorderGold
)

@Composable
fun AmafarangaTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = AmafarangaDarkColors,
        content = content
    )
}
