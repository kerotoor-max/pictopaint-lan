# Keep Capacitor plugin classes, methods, and annotations
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod
-keep class com.getcapacitor.** { *; }
-keep @com.getcapacitor.annotation.CapacitorPlugin class * { *; }
-keepclassmembers class * {
    @com.getcapacitor.PluginMethod <methods>;
}

# Keep Drawdle native plugin & LAN server classes
-keep class com.pictopaint.app.** { *; }

# Keep NanoHTTPD & Java-WebSocket runtime classes
-keep class fi.iki.elonen.** { *; }
-keep class org.java_websocket.** { *; }
-dontwarn org.slf4j.**
-dontwarn java.awt.**
-dontwarn javax.naming.**
-dontwarn javax.management.**
