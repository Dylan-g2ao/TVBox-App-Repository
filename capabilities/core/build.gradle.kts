plugins { id("com.android.library") }

android {
    namespace = "com.example.tvboxhost.capabilities"
    compileSdk { version = release(37) }
    defaultConfig { minSdk = 24 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
}

dependencies {
    api("androidx.webkit:webkit:1.18.0")
    api(libs.androidx.activity.ktx)
}
