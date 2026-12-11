// The matrimony app's ad SDK is left out of the copy inside the Pondy apps:
// the same names, doing nothing (initialize says "no", so no ad is asked for).

class MaxConfiguration {}

class InterstitialListener {
  const InterstitialListener({
    this.onAdLoadedCallback,
    this.onAdLoadFailedCallback,
    this.onAdDisplayedCallback,
    this.onAdDisplayFailedCallback,
    this.onAdClickedCallback,
    this.onAdHiddenCallback,
    this.onAdRevenuePaidCallback,
  });
  final void Function(dynamic ad)? onAdLoadedCallback;
  final void Function(String adUnitId, dynamic error)? onAdLoadFailedCallback;
  final void Function(dynamic ad)? onAdDisplayedCallback;
  final void Function(dynamic ad, dynamic error)? onAdDisplayFailedCallback;
  final void Function(dynamic ad)? onAdClickedCallback;
  final void Function(dynamic ad)? onAdHiddenCallback;
  final void Function(dynamic ad)? onAdRevenuePaidCallback;
}

class RewardedAdListener extends InterstitialListener {
  const RewardedAdListener({
    super.onAdLoadedCallback,
    super.onAdLoadFailedCallback,
    super.onAdDisplayedCallback,
    super.onAdDisplayFailedCallback,
    super.onAdClickedCallback,
    super.onAdHiddenCallback,
    super.onAdRevenuePaidCallback,
    this.onAdReceivedRewardCallback,
  });
  final void Function(dynamic ad, dynamic reward)? onAdReceivedRewardCallback;
}

class AdViewAdListener {
  const AdViewAdListener({
    this.onAdLoadedCallback,
    this.onAdLoadFailedCallback,
    this.onAdClickedCallback,
    this.onAdExpandedCallback,
    this.onAdCollapsedCallback,
    this.onAdRevenuePaidCallback,
  });
  final void Function(dynamic ad)? onAdLoadedCallback;
  final void Function(String adUnitId, dynamic error)? onAdLoadFailedCallback;
  final void Function(dynamic ad)? onAdClickedCallback;
  final void Function(dynamic ad)? onAdExpandedCallback;
  final void Function(dynamic ad)? onAdCollapsedCallback;
  final void Function(dynamic ad)? onAdRevenuePaidCallback;
}

class AppLovinMAX {
  static Future<MaxConfiguration?> initialize(String key) async => null;
  static void setInterstitialListener(InterstitialListener? l) {}
  static void setRewardedAdListener(RewardedAdListener? l) {}
  static void setBannerListener(AdViewAdListener? l) {}
  static void setMRecListener(AdViewAdListener? l) {}
  static void loadInterstitial(String id) {}
  static void loadRewardedAd(String id) {}
}
