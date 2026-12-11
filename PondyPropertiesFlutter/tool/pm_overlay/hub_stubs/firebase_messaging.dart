// Push notifications belong to the installed app; the matrimony copy hears none.

class RemoteMessage {}

class FirebaseMessaging {
  static Stream<RemoteMessage> get onMessage => const Stream.empty();
}
