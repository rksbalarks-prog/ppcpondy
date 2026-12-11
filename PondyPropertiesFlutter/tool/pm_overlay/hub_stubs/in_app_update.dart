// The "new version is ready" check belongs to the installed app.

enum UpdateAvailability { unknown, updateNotAvailable, updateAvailable, developerTriggeredUpdateInProgress }

enum AppUpdateResult { success, userDeniedUpdate, inAppUpdateFailed }

class AppUpdateInfo {
  UpdateAvailability get updateAvailability => UpdateAvailability.updateNotAvailable;
  bool get immediateUpdateAllowed => false;
  bool get flexibleUpdateAllowed => false;
}

class InAppUpdate {
  static Future<AppUpdateInfo> checkForUpdate() async => AppUpdateInfo();
  static Future<AppUpdateResult> performImmediateUpdate() async => AppUpdateResult.inAppUpdateFailed;
  static Future<AppUpdateResult> startFlexibleUpdate() async => AppUpdateResult.inAppUpdateFailed;
  static Future<void> completeFlexibleUpdate() async {}
}
