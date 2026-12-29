import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:volti_api/volti_api.dart';
import 'package:volti_cliente/core/backend.dart';
import 'package:volti_cliente/core/services.dart';
import 'package:volti_flutter/volti_flutter.dart';
import 'package:volti_cliente/core/session.dart';
import 'package:volti_cliente/features/account/account_screens.dart';
import 'package:volti_cliente/features/home/home_screen.dart';
import 'package:volti_cliente/features/summary/summary_screen.dart';
import 'package:volti_cliente/features/reservation/depot_reservation_screen.dart';
import 'package:volti_cliente/features/ride/ride_screen.dart';
import 'package:volti_cliente/l10n/app_localizations.dart';

import 'helpers.dart';

/// Tela de celular (Pixel, 412 x 915 dp) com escala de texto [scale].
void phone(WidgetTester t, {double scale = 1}) {
  t.view.physicalSize = const Size(412, 915);
  t.view.devicePixelRatio = 1;
  t.platformDispatcher.textScaleFactorTestValue = scale;
  addTearDown(t.view.reset);
  addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
}

class RideBackend extends FakeBackend {
  @override
  Future<Rental?> currentRental() async => sampleRental();
  @override
  Future<Rental> rental(String id) async => sampleRental();
  @override
  Future<Vehicle> vehicleByCode(String code) async => sampleVehicle();
  @override
  Future<List<GeoZone>> zones() async => [];
}

class SlowHistory extends FakeBackend {
  final done = Completer<List<Rental>>();
  @override
  Future<List<Rental>> rentals() => done.future;
}

class HomeBackend extends FakeBackend {
  HomeBackend(this.depotList);
  final Completer<List<Depot>> depotList;
  @override
  Future<List<Depot>> depots({double? lat, double? lng}) => depotList.future;
  @override
  Future<List<SwapStation>> swapStations({double? lat, double? lng}) async => [];
  @override
  Future<List<GeoZone>> zones() async => [];
  @override
  Future<Reservation?> currentReservation() async => null;
  @override
  Future<Rental?> currentRental() async => null;
}

Future<void> pumpHome(WidgetTester t, HomeBackend backend, {KycStatus kyc = KycStatus.approved}) async {
  await t.pumpWidget(testApp(const HomeScreen(), overrides: [
    backendProvider.overrideWithValue(backend),
    pushServiceProvider.overrideWithValue(NoopPushService()),
    locationServiceProvider.overrideWithValue(FakeLocation()),
    sessionProvider.overrideWith(() => FakeSession(session(kyc: kyc))),
  ]));
}

class ReceiptBackend extends FakeBackend {
  @override
  Future<Receipt> receipt(String rentalId) async => Receipt((b) => b
    ..rentalId = 'r1'
    ..number = '000123'
    ..issuedAt = DateTime.utc(2026, 10, 21)
    ..vehicleCode = 'VLT-001'
    ..planCode = PlanCode.minute
    ..coverage = InsuranceCoverage.basic
    ..startedAt = DateTime.utc(2026, 10, 21, 10)
    ..endedAt = DateTime.utc(2026, 10, 21, 10, 25)
    ..durationSeconds = 1500
    ..breakdown = PriceBreakdown((p) => p
      ..lines.add(PriceLine((l) => l
        ..code = 'time'
        ..description = 'Tempo de uso com tarifa por minuto no plano avulso'
        ..amountCents = 1975))
      ..subtotalCents = 1975
      ..discountCents = 0
      ..insuranceCents = 0
      ..feesCents = 100
      ..totalCents = 2075).toBuilder());
}

void main() {
  group('resumo da corrida', () {
    testWidgets('texto a 200% nao estoura e nao mostra total nem valores', (t) async {
      phone(t, scale: 2);
      await t.pumpWidget(testApp(const SummaryScreen(rentalId: 'r1'), overrides: [
        backendProvider.overrideWithValue(ReceiptBackend()),
      ]));
      await t.pump();
      await t.pump(const Duration(seconds: 2));
      expect(find.byKey(const Key('receipt-total')), findsNothing);
      expect(find.textContaining('R\$'), findsNothing);
      expect(t.takeException(), isNull);
      await t.pumpWidget(const SizedBox());
    });
  });

  test('plurais em pt-BR', () async {
    final l = await AppLocalizations.delegate.load(const Locale('pt', 'BR'));
    expect(l.starsLabel(1), '1 estrela');
    expect(l.unreadMessages(3), '3 mensagens novas');
  });

  group('mapa', () {
    testWidgets('esqueleto enquanto carrega e estado vazio com tentar de novo, 200% sem estouro', (t) async {
      phone(t, scale: 2);
      final backend = HomeBackend(Completer());
      await pumpHome(t, backend);
      await t.pump(const Duration(milliseconds: 50));
      expect(find.byKey(const Key('depot-skeleton')), findsOneWidget);
      backend.depotList.complete([]);
      await t.pump();
      await t.pump(const Duration(seconds: 1));
      expect(find.byKey(const Key('depot-skeleton')), findsNothing);
      expect(find.text('Nenhum galpão disponível'), findsOneWidget);
      expect(find.text('Tentar de novo'), findsOneWidget);
      expect(t.takeException(), isNull);
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('aviso de KYC e um botao para leitores de tela', (t) async {
      phone(t);
      final h = t.ensureSemantics();
      final backend = HomeBackend(Completer()..complete([]));
      await pumpHome(t, backend, kyc: KycStatus.pending);
      await t.pump();
      await t.pump(const Duration(seconds: 1));
      expect(
        find.bySemanticsLabel(RegExp('^Verificação em análise')),
        findsOneWidget,
      );
      h.dispose();
      await t.pumpWidget(const SizedBox());
    });
  });

  group('reserva', () {
    testWidgets('sem reserva mostra estado vazio com ir para o inicio', (t) async {
      phone(t);
      await t.pumpWidget(testApp(const DepotReservationScreen(reservationId: 'res1'), overrides: [
        backendProvider.overrideWithValue(HomeBackend(Completer())),
        locationServiceProvider.overrideWithValue(FakeLocation()),
        sessionProvider.overrideWith(() => FakeSession(session())),
      ]));
      await t.pump();
      await t.pump(const Duration(seconds: 1));
      expect(find.text('Reserva não encontrada'), findsOneWidget);
      expect(find.text('Ir para o início'), findsOneWidget);
      await t.pumpWidget(const SizedBox());
    });
  });

  group('conta', () {
    testWidgets('historico: esqueleto no carregamento, estado vazio com acao, 200% sem estouro', (t) async {
      phone(t, scale: 2);
      final backend = SlowHistory();
      await t.pumpWidget(testApp(const HistoryScreen(), overrides: [backendProvider.overrideWithValue(backend)]));
      await t.pump();
      expect(find.byType(VoltiSkeleton), findsOneWidget);
      backend.done.complete([]);
      await t.pumpAndSettle();
      expect(find.byType(VoltiSkeleton), findsNothing);
      expect(find.text('Nenhuma corrida ainda'), findsOneWidget);
      expect(find.text('Ir para o mapa'), findsOneWidget);
      expect(t.takeException(), isNull);
    });
  });

  group('corrida (HUD)', () {
    late FakeRealtime rt;

    Future<void> pumpRide(WidgetTester t, {double scale = 1}) async {
      phone(t, scale: scale);
      rt = FakeRealtime();
      await t.pumpWidget(testApp(const RideScreen(), overrides: [
        backendProvider.overrideWithValue(RideBackend()),
        realtimeFactoryProvider.overrideWithValue(() => rt),
        locationServiceProvider.overrideWithValue(FakeLocation()),
      ]));
      await t.pump();
      await t.pump(const Duration(milliseconds: 50));
    }

    testWidgets('medidor le velocidade e limite; SOS tem rotulo e dica', (t) async {
      final h = t.ensureSemantics();
      await pumpRide(t);
      rt.emit(const VehiclePositionEvent(lat: -23.5, lng: -46.6, speedKmh: 30, batteryPct: 70, speedLimitKmh: 32));
      await t.pump();
      await t.pump(const Duration(milliseconds: 400));
      expect(find.bySemanticsLabel('Velocidade 30 quilômetros por hora, limite 32'), findsOneWidget);
      final gauge = t.widget<VoltiSpeedGauge>(find.byKey(const Key('ride-gauge')));
      expect(VoltiSpeedGauge.colorFor(gauge.speedKmh!, gauge.limitKmh), VoltiColors.sun400);
      expect(
        t.getSemantics(find.byKey(const Key('sos-button'))),
        isSemantics(label: 'SOS', hint: 'Ligar para o suporte ou compartilhar sua localização', isButton: true),
      );
      h.dispose();
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('"Mais opcoes" e as acoes da folha tem alvo >= 44 px', (t) async {
      await pumpRide(t);
      Size target(Finder f) => t.getSize(find.ancestor(of: f, matching: find.byType(VoltiPressable)).first);
      expect(target(find.text('Mais opções')).height, greaterThanOrEqualTo(44));
      await t.tap(find.byKey(const Key('ride-more')));
      await t.pump();
      await t.pump(const Duration(milliseconds: 500));
      for (final label in ['Reportar problema', 'Compartilhar trajeto']) {
        expect(target(find.text(label)).height, greaterThanOrEqualTo(44), reason: label);
      }
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('faixa de zona entra e sai animando, sem salto', (t) async {
      await pumpRide(t);
      rt.emit(const ZoneNotice(zoneType: 'reduced_speed', transition: 'ENTER', message: 'Área de pedestres.', speedLimitKmh: 6));
      await t.pump();
      await t.pump(const Duration(milliseconds: 500));
      expect(find.text('Velocidade reduzida · limite 6 km/h'), findsOneWidget);
      rt.emit(const ZoneNotice(zoneType: 'reduced_speed', transition: 'EXIT', message: 'Área de pedestres.'));
      await t.pump();
      await t.pump(const Duration(milliseconds: 100));
      // Saindo: o texto continua (ultimo aviso) enquanto a faixa encolhe.
      expect(find.text('Velocidade reduzida · limite 6 km/h'), findsOneWidget);
      await t.pump(const Duration(milliseconds: 500));
      expect(find.text('Velocidade reduzida · limite 6 km/h'), findsNothing);
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('sem tempo real mostra a faixa escura', (t) async {
      await pumpRide(t);
      rt.conn.add(false);
      await t.pump();
      await t.pump(const Duration(milliseconds: 500));
      expect(find.text('Sem conexão em tempo real'), findsOneWidget);
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('texto a 200% nao estoura', (t) async {
      await pumpRide(t, scale: 2);
      rt.emit(const ZoneNotice(zoneType: 'forbidden', transition: 'ENTER', message: 'Área proibida para motos.'));
      rt.conn.add(false);
      await t.pump();
      await t.pump(const Duration(milliseconds: 600));
      expect(t.takeException(), isNull);
      await t.pumpWidget(const SizedBox());
    });
  });
}
