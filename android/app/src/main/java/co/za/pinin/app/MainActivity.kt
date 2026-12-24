package co.za.pinin.app

import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import com.getcapacitor.BridgeActivity
import com.google.firebase.messaging.FirebaseMessaging

class MainActivity : BridgeActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        requestSystemNotificationPermission()
    }

    private fun requestSystemNotificationPermission() {
        if (
            Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(
                this,
                android.Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
        ) {
            registerForFirebaseMessaging()
        } else {
            ActivityCompat.requestPermissions(
                this,
                arrayOf(android.Manifest.permission.POST_NOTIFICATIONS),
                NOTIFICATION_PERMISSION_CODE
            )
        }
    }

    private fun registerForFirebaseMessaging() {
        FirebaseMessaging.getInstance().token.addOnCompleteListener(this) { task ->
            if (!task.isSuccessful) {
                android.util.Log.w("PinInFCM", "FCM token registration failed", task.exception)
            } else {
                android.util.Log.d("PinInFCM", "FCM token registration completed")
            }
        }
    }

    override fun onRequestPermissionsResult(
        requestCode: Int,
        permissions: Array<out String>,
        grantResults: IntArray
    ) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (
            requestCode == NOTIFICATION_PERMISSION_CODE &&
            grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED
        ) {
            registerForFirebaseMessaging()
        }
    }

    companion object {
        const val NOTIFICATION_PERMISSION_CODE = 1001
    }
}
