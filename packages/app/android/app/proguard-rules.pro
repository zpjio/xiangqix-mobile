# Preserve Capacitor bridge, plugins, and WebView JS interfaces under R8 minification.
-keep class com.getcapacitor.** { *; }
-keep class com.xiangqix.app.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
    @android.webkit.JavascriptInterface <methods>;
}
-keepattributes SourceFile,LineNumberTable
