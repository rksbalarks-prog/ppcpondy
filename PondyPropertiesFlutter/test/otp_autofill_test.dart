import 'package:flutter_test/flutter_test.dart';
import 'package:pondy_properties/services/otp_autofill.dart';

void main() {
  test('picks the 6-digit OTP out of an SMS', () {
    expect(OtpAutofill.extractCode('482913 is your Pondy Properties OTP. Valid 10 min'), '482913');
    expect(OtpAutofill.extractCode('Your OTP is 004512 - Pondy Property, call 0413-2914409'), '004512');
    expect(OtpAutofill.extractCode('Dear user, OTP 5521 for login'), '5521');
    expect(OtpAutofill.extractCode('No code here'), isNull);
  });
}
