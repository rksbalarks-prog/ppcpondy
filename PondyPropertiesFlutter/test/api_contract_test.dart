import 'package:flutter_test/flutter_test.dart';
import 'package:pondy_properties/models/misc_models.dart';
import 'package:pondy_properties/services/activity_service.dart';
import 'package:pondy_properties/services/response_utils.dart';

/// Response shapes copied from the PPC routes (Details/DetailRouter.js,
/// Offer/OfferRouter.js, AddRouter.js ...), so the app keeps reading them.
void main() {
  group('asList', () {
    test('reads one-off list keys such as interestRequestsData', () {
      final rows = asList({
        'message': 'Interest requests fetched successfully',
        'interestRequestsData': [
          {'ppcId': 1001, 'photos': []},
          {'ppcId': 1002, 'photos': []},
        ],
      });
      expect(rows.map((r) => r['ppcId']), [1001, 1002]);
    });

    test('a bare message envelope is empty, not a phantom row', () {
      expect(asList({'message': 'No properties found for this owner.'}), isEmpty);
      expect(asList({'success': false, 'message': 'x'}), isEmpty);
    });

    test('a single record is still a one-item list', () {
      expect(asList({'ppcId': 5, 'message': 'hi'}).length, 1);
    });
  });

  group('asCount', () {
    test('reads the per-route count keys', () {
      expect(asCount({'interestBuyersCount': 4}), 4);
      expect(asCount({'expiredCount': 2, 'expiredPlans': []}), 2);
      expect(asCount({'totalPlansCount': 3}), 3);
      expect(asCount({'success': true, 'contactOwnersCount': 0, 'owners': []}), 0);
      expect(asCount({'totalMatches': 7, 'data': []}), 7);
      expect(asCount({'success': true, 'count': 9}), 9);
    });
  });

  group('ActivityService.expand', () {
    test('owner lists become one row per buyer number', () {
      final feed = ActivityService.feedByKey('interestedBuyers')!;
      final rows = ActivityService.expand(feed, [
        {
          'ppcId': 1001,
          'propertyType': 'House',
          'interestedUsers': ['+919000000001', 'undefined', '+919000000002'],
        },
      ]);
      expect(rows.length, 2);
      final e = ActivityEntry(rows.first);
      expect(e.ppcId, '1001');
      expect(e.phone, '+919000000001');
    });

    test('viewed buyers are flattened per viewed property', () {
      final feed = ActivityService.feedByKey('viewedBuyers')!;
      final rows = ActivityService.expand(feed, [
        {
          'viewerPhoneNumber': '9000000003',
          'viewedProperties': [
            {'ppcId': 7, 'viewedAt': '2026-12-01T00:00:00Z', 'propertyDetails': {'ppcId': 7}},
          ],
        },
      ]);
      final e = ActivityEntry(rows.single);
      expect(e.phone, '9000000003');
      expect(e.ppcId, '7');
    });

    test('offer rows expose the buyer and the offered price', () {
      final e = ActivityEntry({
        'ppcId': 9,
        'offeredPrice': 2500000,
        'buyerPhoneNumber': '9000000004',
      });
      expect(e.offerAmount, 2500000);
      expect(e.phone, '9000000004');
    });

    test('remove/undo go to the PUT routes keyed by ppcId + buyer', () {
      final feed = ActivityService.feedByKey('offersFromBuyers')!;
      expect(
        feed.resolve(feed.deletePath!, '+919999999999',
            ppcId: '9', who: '9000000004'),
        '/offers/delete/9/9000000004',
      );
      // Since 15 Dec 2026 these routes only touch the request entry, never
      // the property status, so the app offers Remove on them too.
      expect(ActivityService.feedByKey('interestedBuyers')!.deletePath,
          '/interest/delete/{ppcId}/{who}');
      expect(ActivityService.feedByKey('mySoldOutReports')!.deletePath,
          '/soldout/delete/{ppcId}/{phone}');
    });

    test('address request lists follow the web (owner menu = /buyer/)', () {
      expect(ActivityService.feedByKey('addressRequestsOwner')!.path,
          '/address-requests/buyer/{phone}');
      expect(ActivityService.feedByKey('addressRequestsBuyer')!.path,
          '/address-requests/owner/{phone}');
    });
  });
}
