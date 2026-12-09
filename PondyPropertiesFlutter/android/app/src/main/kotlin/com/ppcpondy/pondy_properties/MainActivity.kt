package com.ppcpondy.pondy_properties

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import com.google.android.gms.auth.api.phone.SmsRetriever
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.android.gms.common.api.Status
import io.flutter.embedding.android.FlutterActivity
import io.flutter.embedding.engine.FlutterEngine
import io.flutter.plugin.common.MethodChannel

/**
 * OTP auto read (9 Dec 2026): Google's SMS User Consent API.
 *
 * Dart calls "start" when the OTP box opens. The next SMS (within 5 minutes)
 * that holds a code makes Android ask "Allow Pondy Properties to read this
 * message?" — on Allow the whole text goes back to Dart, which picks out the
 * code. No READ_SMS permission and no change to the server's SMS text needed.
 */
class MainActivity : FlutterActivity() {
    private val channelName = "pondyproperty/otp_autofill"
    private val consentRequest = 4711
    private var channel: MethodChannel? = null
    private var receiver: BroadcastReceiver? = null

    override fun configureFlutterEngine(flutterEngine: FlutterEngine) {
        super.configureFlutterEngine(flutterEngine)
        channel = MethodChannel(flutterEngine.dartExecutor.binaryMessenger, channelName).also {
            it.setMethodCallHandler { call, result ->
                when (call.method) {
                    "start" -> result.success(startListening())
                    "stop" -> { stopListening(); result.success(null) }
                    else -> result.notImplemented()
                }
            }
        }
    }

    private fun startListening(): Boolean {
        stopListening()
        return try {
            SmsRetriever.getClient(this).startSmsUserConsent(null)
            val r = object : BroadcastReceiver() {
                override fun onReceive(context: Context?, intent: Intent?) {
                    if (intent?.action != SmsRetriever.SMS_RETRIEVED_ACTION) return
                    val extras = intent.extras ?: return
                    @Suppress("DEPRECATION")
                    val status = extras.get(SmsRetriever.EXTRA_STATUS) as? Status ?: return
                    if (status.statusCode != CommonStatusCodes.SUCCESS) return
                    @Suppress("DEPRECATION")
                    val consent = extras.getParcelable<Intent>(SmsRetriever.EXTRA_CONSENT_INTENT)
                        ?: return
                    try {
                        startActivityForResult(consent, consentRequest)
                    } catch (_: Exception) {
                    }
                }
            }
            val filter = IntentFilter(SmsRetriever.SMS_RETRIEVED_ACTION)
            if (Build.VERSION.SDK_INT >= 33) {
                registerReceiver(r, filter, SmsRetriever.SEND_PERMISSION, null,
                    Context.RECEIVER_EXPORTED)
            } else {
                registerReceiver(r, filter, SmsRetriever.SEND_PERMISSION, null)
            }
            receiver = r
            true
        } catch (_: Exception) {
            false // no Google Play services: the person types the code
        }
    }

    private fun stopListening() {
        receiver?.let { try { unregisterReceiver(it) } catch (_: Exception) {} }
        receiver = null
    }

    @Deprecated("FlutterActivity still routes results through here")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode != consentRequest) return
        stopListening()
        if (resultCode == Activity.RESULT_OK) {
            val sms = data?.getStringExtra(SmsRetriever.EXTRA_SMS_MESSAGE)
            if (!sms.isNullOrEmpty()) channel?.invokeMethod("sms", sms)
        }
    }

    override fun onDestroy() {
        stopListening()
        super.onDestroy()
    }
}
