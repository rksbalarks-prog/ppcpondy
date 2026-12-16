import { useEffect } from 'react';

// The account-deletion page is a static page outside this React build:
// public/delete-account/index.html (live at pondyproperty.com/delete-account/,
// the Google Play "Delete account" URL). It proves the number with the private
// OTP (/hub/otp/*) and then calls POST /user/self-delete with the signed
// ticket - the backend no longer accepts a bare phone number (16 Dec 2026).
// nginx serves that file before this SPA, so this route is only reached by an
// in-app link: send the browser to the static page.
export default function DeleteAccount() {
  useEffect(() => {
    window.location.replace('/delete-account/');
  }, []);
  return null;
}
