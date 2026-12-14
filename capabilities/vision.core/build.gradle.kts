plugins { id("com.android.library") }

android {
    namespace = "com.example.tvboxhost.capabilities.vision"
    compileSdk { version = release(37) }
    defaultConfig { minSdk = 24 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
}

dependencies {
    api("androidx.camera:camera-lifecycle:1.5.1")
    implementation(libs.androidx.core.ktx)
    testImplementation(libs.junit)
}
