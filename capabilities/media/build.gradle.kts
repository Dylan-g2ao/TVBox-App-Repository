plugins { id("com.android.library") }

android {
    namespace = "com.example.tvboxhost.capabilities.media"
    compileSdk { version = release(37) }
    defaultConfig { minSdk = 24 }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_11
        targetCompatibility = JavaVersion.VERSION_11
    }
}

dependencies { api(project(":capabilities:core")) }
