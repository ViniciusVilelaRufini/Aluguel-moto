// Achados da rodada 2 do QA do app do cliente (Task 15): cada achado com teste a 100% e a 200% de fonte.

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:volti_api/volti_api.dart';
import 'package:volti_cliente/core/backend.dart';
import 'package:volti_cliente/core/clock.dart';
import 'package:volti_cliente/core/router.dart';
import 'package:volti_cliente/core/services.dart';
import 'package:volti_cliente/core/session.dart';
import 'package:volti_cliente/features/account/help_screens.dart';
import 'package:volti_cliente/features/ride/ride_screen.dart' show RideScreen;
import 'package:volti_flutter/volti_flutter.dart';

import 'galpao_fixtures.dart';
import 'helpers.dart';
import 'qa_cliente_test.dart' show phone;
import 'swap_fixtures.dart';

/// Backend de corrida cujo aluguel (e portanto `startedAt`/`pausedSeconds`) o teste controla.
class _Ride extends FakeBackend {
  _Ride(this.rentalNow);
  Rental rentalNow;
  int reads = 0;
  @override
  Future<Rental?> currentRental() async {
    reads++;
    return rentalNow;
  }

  @override
  Future<Vehicle> vehicleByCode(String code) async => sampleVehicle();
  @override
  Future<List<GeoZone>> zones() async => const [];
  @override
  Future<List<PricingPlan>> plans() async => const [];
}

void main() {
  for (final scale in [1.0, 2.0]) {
    final pct = (scale * 100).round();


    testWidgets('R2-07 selo do OptionCard abraca o texto, nao a coluna a $pct%', (t) async {
      phone(t, scale: scale);
      await t.pumpWidget(testApp(const Scaffold(
        body: Padding(
          padding: EdgeInsets.all(16),
          child: OptionCard(title: 'Seguro básico', badge: 'Obrigatório', description: 'Danos a terceiros', selected: true),
        ),
      )));
      await settle(t);
      final badge = t.getSize(find.ancestor(of: find.text('Obrigatório'), matching: find.byType(Container)).first);
      final text = t.getSize(find.text('Obrigatório'));
      expect(badge.width, lessThanOrEqualTo(text.width + 12 * (scale > 1 ? scale : 1) + 1));
      expect(t.takeException(), isNull);
    });

    testWidgets('R2-03 ajuda descreve o fluxo do galpao a $pct%', (t) async {
      phone(t, scale: scale, size: const Size(412, 4000));
      await t.pumpWidget(testApp(const HelpScreen()));
      await settle(t);
      await t.tap(find.text('Como destravo uma moto?'));
      await settle(t);
      expect(find.textContaining('Escanear'), findsNothing);
      expect(find.textContaining('guidão'), findsNothing);
      expect(find.textContaining('galpão'), findsWidgets);
      await t.tap(find.text('Como encerro a corrida?'));
      await settle(t);
      expect(find.textContaining('Devolva a moto no galpão'), findsOneWidget);
      expect(find.textContaining('estação'), findsWidgets);
      expect(t.takeException(), isNull);
    });

    group('R2-04 corrida sem cronometro a $pct%', () {
      Future<void> pump(WidgetTester t, _Ride b) async {
        phone(t, scale: scale, size: const Size(412, 1800));
        await t.pumpWidget(testApp(const RideScreen(), overrides: [
          backendProvider.overrideWithValue(b),
          realtimeFactoryProvider.overrideWithValue(() => FakeRealtime()),
          locationServiceProvider.overrideWithValue(FakeLocation()),
        ]));
        await t.pump();
        await t.pump(const Duration(milliseconds: 50));
      }

      testWidgets('ao voltar do segundo plano relê o aluguel (status), sem tempo na tela', (t) async {
        final b = _Ride(sampleRental());
        await pump(t, b);
        final reads = b.reads;
        expect(t.widget<Text>(find.byKey(const Key('ride-caption'))).data, startsWith('Em corrida'));
        b.rentalNow = sampleRental(status: RentalStatus.paused);
        t.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
        await t.pump();
        await t.pump(const Duration(milliseconds: 50));
        expect(b.reads, greaterThan(reads));
        expect(find.byKey(const Key('ride-clock')), findsNothing);
        expect(t.widget<Text>(find.byKey(const Key('ride-caption'))).data, startsWith('Corrida pausada'));
        await t.pumpWidget(const SizedBox());
      });
    });

    group('R2-05 home com corrida ativa a $pct%', () {
      testWidgets('mostra a corrida, sem "Escolher moto" nem o passe', (t) async {
        phone(t, scale: scale, size: const Size(412, 915));
        final router = GoRouter(initialLocation: '/home', routes: appRoutes());
        addTearDown(router.dispose);
        await t.pumpWidget(testRouterApp(router, overrides: [
          backendProvider.overrideWithValue(SwapBackend()),
          pushServiceProvider.overrideWithValue(NoopPushService()),
          locationServiceProvider.overrideWithValue(FakeLocation()),
          sessionProvider.overrideWith(() => FakeSession(session())),
          clockProvider.overrideWithValue(() => thu10),
          realtimeFactoryProvider.overrideWithValue(() => FakeRealtime()),
        ]));
        await settle(t);
        expect(find.byKey(const Key('home-ride-card')), findsOneWidget);
        expect(find.text('Corrida em andamento'), findsOneWidget);
        expect(find.text('Voltar à corrida'), findsOneWidget);
        expect(find.text('Escolher moto'), findsNothing);
        expect(find.byKey(const Key('home-promos')), findsNothing);
        expect(find.textContaining('passe'), findsNothing);
        expect(t.takeException(), isNull);
        await t.pumpWidget(const SizedBox());
      });
    });
  }
}
