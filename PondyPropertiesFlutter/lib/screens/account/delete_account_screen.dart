import 'dart:async';

import 'package:flutter/material.dart';
import 'package:provider/provider.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/api_client.dart';
import '../../core/theme.dart';
import '../../routes.dart';
import '../../services/account_delete_service.dart';
import '../../state/session_provider.dart';

/// In-app account deletion (Google Play User Data policy, 16 Dec 2026).
/// Same flow as the web page pondyproperty.com/delete-account/:
///   1. OTP to the signed-in number (POST /hub/otp/send - the private OTP)
///   2. verify it (POST /hub/otp/verify) -> a fresh ticket for this number
///   3. tick + confirm -> POST /user/self-delete {hubTicket, reason}
///   4. sign out (quietly - no "logged out" WhatsApp notice).
/// Numbers outside India have no private OTP: they get the email route.
class DeleteAccountScreen extends StatefulWidget {
  const DeleteAccountScreen({super.key});

  static const supportEmail = 'info.ppc@gmail.com';

  @override
  State<DeleteAccountScreen> createState() => _DeleteAccountScreenState();
}

enum _Step { intro, otp, confirm }

class _DeleteAccountScreenState extends State<DeleteAccountScreen> {
  final _otp = TextEditingController();
  final _reason = TextEditingController();
  _Step _step = _Step.intro;
  bool _busy = false;
  bool _sure = false;
  String? _error;
  String? _ticket;
  int _wait = 0;
  Timer? _timer;

  @override
  void dispose() {
    _timer?.cancel();
    _otp.dispose();
    _reason.dispose();
    super.dispose();
  }

  void _startWait() {
    _timer?.cancel();
    setState(() => _wait = 30);
    _timer = Timer.periodic(const Duration(seconds: 1), (t) {
      if (!mounted) return t.cancel();
      setState(() => _wait -= 1);
      if (_wait <= 0) t.cancel();
    });
  }

  Future<void> _sendOtp(String phone) async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await AccountDeleteService.sendOtp(phone);
      if (!mounted) return;
      _otp.clear();
      setState(() => _step = _Step.otp);
      _startWait();
    } catch (e) {
      if (mounted) setState(() => _error = describeError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _verify(String phone) async {
    final code = _otp.text.trim();
    if (!RegExp(r'^\d{6}$').hasMatch(code)) {
      setState(() => _error = 'Enter the 6-digit OTP.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final ticket = await AccountDeleteService.verifyOtp(phone, code);
      if (!mounted) return;
      _timer?.cancel();
      setState(() {
        _ticket = ticket;
        _step = _Step.confirm;
      });
    } catch (e) {
      if (mounted) setState(() => _error = describeError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _delete() async {
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        content: const Text('This cannot be undone. Delete your account now?'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: Colors.red.shade700),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete my account'),
          ),
        ],
      ),
    );
    if (ok != true || !mounted) return;

    final session = context.read<SessionProvider>();
    final navigator = Navigator.of(context, rootNavigator: true);
    final messenger = ScaffoldMessenger.maybeOf(context);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final reason = _reason.text.trim();
      await AccountDeleteService.deleteAccount(
          _ticket!, reason.isEmpty ? 'Deleted by user in the app' : reason);
      await session.signOut(quiet: true);
      navigator.pushNamedAndRemoveUntil(AppRoutes.login, (_) => false);
      messenger?.showSnackBar(
          const SnackBar(content: Text('Your account has been deleted.')));
    } catch (e) {
      if (!mounted) return;
      final expired = e is ApiException && e.statusCode == 401;
      setState(() {
        _busy = false;
        if (expired) {
          _ticket = null;
          _sure = false;
          _step = _Step.intro;
          _error = 'Your OTP check has expired. Please verify again.';
        } else {
          _error = describeError(e);
        }
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = context.watch<SessionProvider>();
    final full = session.phoneNumber ?? '';
    final phone = session.phoneDigits;
    final allDigits = full.replaceAll(RegExp(r'\D'), '');
    final indian = full.startsWith('+91') && allDigits.length == 12;

    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        title: const Text('Delete Account'),
        backgroundColor: AppColors.teal,
        foregroundColor: Colors.white,
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(18, 20, 18, 32),
          children: [
            Center(
              child: Container(
                width: 56,
                height: 56,
                decoration: BoxDecoration(
                  color: Colors.red.shade50,
                  shape: BoxShape.circle,
                  border: Border.all(color: Colors.red.shade100, width: 2),
                ),
                child: Icon(Icons.delete_outline,
                    color: Colors.red.shade700, size: 28),
              ),
            ),
            const SizedBox(height: 12),
            const Text('Delete your Pondy Properties account',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 19, fontWeight: FontWeight.w800)),
            const SizedBox(height: 4),
            Text('Account: $full',
                textAlign: TextAlign.center,
                style: const TextStyle(color: Colors.black54)),
            const SizedBox(height: 18),
            _section('What is deleted', const [
              'Your account and profile (name, mobile number, email, address)',
              'Property listings and buyer requirements you posted',
              'Your favourites, contact requests, viewed properties and notifications',
              'Assistant chat messages and app notification tokens',
            ]),
            _section('What is kept', const [
              'Payment and invoice records, kept for up to 8 years where Indian tax law requires',
            ]),
            const SizedBox(height: 8),
            if (!indian)
              _foreign()
            else ...[
              if (_error != null) _errorBox(_error!),
              if (_step == _Step.intro) ..._intro(phone),
              if (_step == _Step.otp) ..._otpStep(phone),
              if (_step == _Step.confirm) ..._confirm(phone),
            ],
          ],
        ),
      ),
    );
  }

  Widget _section(String title, List<String> lines) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(title,
              style:
                  const TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
          const SizedBox(height: 6),
          for (final line in lines)
            Padding(
              padding: const EdgeInsets.only(bottom: 4),
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('•  ', style: TextStyle(height: 1.4)),
                  Expanded(
                      child: Text(line, style: const TextStyle(height: 1.4))),
                ],
              ),
            ),
        ],
      ),
    );
  }

  Widget _errorBox(String text) {
    return Container(
      margin: const EdgeInsets.only(bottom: 14),
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.red.shade50,
        border: Border.all(color: Colors.red.shade100),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(text, style: TextStyle(color: Colors.red.shade800)),
    );
  }

  Widget _button(String label, VoidCallback? onTap, {bool danger = false}) {
    return SizedBox(
      height: 48,
      child: FilledButton(
        style: FilledButton.styleFrom(
          backgroundColor: danger ? Colors.red.shade700 : AppColors.teal,
          shape:
              RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
        ),
        onPressed: _busy ? null : onTap,
        child: _busy
            ? const SizedBox(
                width: 22,
                height: 22,
                child: CircularProgressIndicator(
                    strokeWidth: 2.5, color: Colors.white))
            : Text(label,
                style:
                    const TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
      ),
    );
  }

  List<Widget> _intro(String phone) => [
        Text('To confirm it is you, we will send an OTP to +91 $phone.'),
        const SizedBox(height: 12),
        _button('Send OTP', () => _sendOtp(phone)),
      ];

  List<Widget> _otpStep(String phone) => [
        Text('Enter the OTP sent to +91 $phone'),
        const SizedBox(height: 10),
        TextField(
          controller: _otp,
          keyboardType: TextInputType.number,
          maxLength: 6,
          autofillHints: const [AutofillHints.oneTimeCode],
          decoration: const InputDecoration(
            hintText: '6-digit OTP',
            counterText: '',
            border: OutlineInputBorder(),
          ),
          onSubmitted: (_) => _verify(phone),
        ),
        const SizedBox(height: 12),
        _button('Verify OTP', () => _verify(phone)),
        const SizedBox(height: 6),
        Center(
          child: _wait > 0
              ? Padding(
                  padding: const EdgeInsets.all(12),
                  child: Text('Resend in ${_wait}s',
                      style: const TextStyle(color: Colors.black45)),
                )
              : TextButton(
                  onPressed: _busy ? null : () => _sendOtp(phone),
                  child: const Text('Resend OTP'),
                ),
        ),
      ];

  List<Widget> _confirm(String phone) => [
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            color: Colors.green.shade50,
            borderRadius: BorderRadius.circular(8),
          ),
          child: Row(
            children: [
              Icon(Icons.verified, color: Colors.green.shade700, size: 20),
              const SizedBox(width: 8),
              Text('Verified: +91 $phone'),
            ],
          ),
        ),
        const SizedBox(height: 14),
        TextField(
          controller: _reason,
          maxLength: 500,
          maxLines: 3,
          decoration: const InputDecoration(
            labelText: 'Why are you leaving? (optional)',
            border: OutlineInputBorder(),
          ),
        ),
        CheckboxListTile(
          value: _sure,
          onChanged: _busy ? null : (v) => setState(() => _sure = v ?? false),
          controlAffinity: ListTileControlAffinity.leading,
          contentPadding: EdgeInsets.zero,
          title: const Text(
              'I understand my account, listings and data will be deleted, '
              'and I cannot log in with this number again.',
              style: TextStyle(fontSize: 14)),
        ),
        const SizedBox(height: 8),
        _button('Delete my account', _sure ? _delete : null, danger: true),
      ];

  Widget _foreign() {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Text('OTP deletion works for Indian numbers. Email us from your '
            'registered details and we will delete your account.'),
        const SizedBox(height: 12),
        _button('Email us', () {
          launchUrl(Uri.parse('mailto:${DeleteAccountScreen.supportEmail}'
              '?subject=Account%20deletion%20request'));
        }),
        const SizedBox(height: 6),
        const Center(
          child: SelectableText(DeleteAccountScreen.supportEmail,
              style: TextStyle(color: Colors.black54)),
        ),
      ],
    );
  }
}
