# Keep Kotlinx Serialization models for Supabase Postgrest & Realtime
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class rw.amafaranga.app.data.** {
    *** Companion;
}
-keepclasseswithmembers class rw.amafaranga.app.data.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep class rw.amafaranga.app.data.**$$serializer { *; }

# Ktor & OkHttp
-dontwarn okhttp3.**
-dontwarn okio.**
-dontwarn io.ktor.**
