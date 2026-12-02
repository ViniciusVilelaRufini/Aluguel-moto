// Marcador da moto suave entre as posicoes reais (~10 s no J16): interpolacao,
// projecao (dead reckoning) e o que continua usando so a posicao real.
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:latlong2/latlong.dart';
import 'package:volti_api/volti_api.dart';
import 'package:volti_cliente/core/backend.dart';
import 'package:volti_cliente/core/geo.dart';
import 'package:volti_cliente/core/services.dart';
import 'package:volti_cliente/features/ride/ride_data.dart';
import 'package:volti_cliente/features/ride/ride_screen.dart';
import 'package:volti_cliente/features/ride/vehicle_motion.dart';

import 'helpers.dart';

const _d = Distance(roundResult: false);
const _a = LatLng(-23.5600, -46.6500);

Duration _s(num seconds) => Duration(microseconds: (seconds * 1e6).round());

/// [meters] de [from] no rumo [bearing].
LatLng _off(LatLng from, double meters, double bearing) => _d.offset(from, meters, bearing);

/// Moto que ja mandou duas posicoes reais: [_a] em t=0 e 50 m ao norte em t=10 s.
VehicleMotion _moving({double speedKmh = 18, VehicleMotion? m}) {
  final motion = m ?? VehicleMotion();
  motion.onFix(_a, speedKmh, Duration.zero);
  motion.onFix(_off(_a, 50, 0), speedKmh, _s(10));
  return motion;
}

class _RideBackend extends FakeBackend {
  @override
  Future<Rental?> currentRental() async => sampleRental();
  @override
  Future<Vehicle> vehicleByCode(String code) async => sampleVehicle();
  @override
  Future<List<GeoZone>> zones() async => const [];
}

void main() {
  group('VehicleMotion (pura)', () {
    test('rumo entre as duas ultimas posicoes reais: norte 0, leste 90, sul 180, oeste 270', () {
      expect(VehicleMotion.bearingBetween(_a, _off(_a, 40, 0)), closeTo(0, .5));
      expect(VehicleMotion.bearingBetween(_a, _off(_a, 40, 90)), closeTo(90, .5));
      expect(VehicleMotion.bearingBetween(_a, _off(_a, 40, 180)), closeTo(180, .5));
      expect(VehicleMotion.bearingBetween(_a, _off(_a, 40, 270)), closeTo(270, .5));
      final m = VehicleMotion();
      m.onFix(_a, 20, Duration.zero);
      m.onFix(_off(_a, 60, 135), 20, _s(10));
      expect(m.heading, closeTo(135, .5));
      expect(m.projecting, isTrue);
    });

    test('interpola do ponto exibido ate a posicao real em 800 ms', () {
      final m = VehicleMotion()..reset(_a, Duration.zero);
      final b = _off(_a, 40, 90);
      m.onFix(b, 0, _s(1));
      expect(m.positionAt(_s(1)), _a);
      final mid = m.positionAt(_s(1.4))!;
      final fromA = _d(_a, mid);
      expect(fromA, greaterThan(1));
      expect(fromA, lessThan(40));
      // Na reta entre A e B.
      expect(VehicleMotion.bearingBetween(_a, mid), closeTo(90, 1));
      expect(m.needsFrames(_s(1.4)), isTrue);
      expect(_d(m.positionAt(_s(1.8))!, b), lessThan(.01));
      expect(m.positionAt(_s(5)), b);
      // Moto parada: sem quadros depois da animacao.
      expect(m.needsFrames(_s(1.8)), isFalse);
    });

    test('projeta adiante no rumo com a velocidade recebida, e a correcao parte do ponto exibido', () {
      final m = _moving(speedKmh: 18); // 5 m/s
      final b = _off(_a, 50, 0);
      final at5 = m.positionAt(_s(15))!;
      expect(_d(b, at5), closeTo(25, .5));
      expect(VehicleMotion.bearingBetween(b, at5), closeTo(0, 1));
      expect(m.needsFrames(_s(15)), isTrue);

      // Posicao real nova chega um pouco atras do projetado: o marcador sai de onde estava.
      final shownBefore = m.positionAt(_s(20))!;
      final c = _off(b, 45, 10);
      m.onFix(c, 18, _s(20));
      expect(_d(m.positionAt(_s(20))!, shownBefore), lessThan(.01));
      // Fim da correcao: em cima do projetado a partir da nova real (c + 0,8 s * 5 m/s).
      expect(_d(c, m.positionAt(_s(20.8))!), closeTo(4, .2));
    });

    test('nao projeta abaixo de 3 km/h (moto parada)', () {
      final m = _moving(speedKmh: 2.9);
      final b = _off(_a, 50, 0);
      expect(m.projecting, isFalse);
      expect(m.positionAt(_s(15)), b);
      expect(m.needsFrames(_s(15)), isFalse);
      expect(m.nextChangeAt(_s(15)), isNull);

      expect(_moving(speedKmh: 3).projecting, isTrue);
    });

    test('para de projetar no teto de tempo (12 s)', () {
      final m = _moving(speedKmh: 30); // 8,33 m/s -> 100 m em 12 s
      final b = _off(_a, 50, 0);
      expect(_d(b, m.positionAt(_s(10 + 12))!), closeTo(100, .5));
      expect(_d(b, m.positionAt(_s(10 + 20))!), closeTo(100, .5));
      expect(m.needsFrames(_s(10 + 11.9)), isTrue);
      expect(m.needsFrames(_s(10 + 12.1)), isFalse);
    });

    test('para de projetar no teto de distancia (150 m), mesmo com velocidade absurda', () {
      final m = _moving(speedKmh: 60); // 16,7 m/s -> 150 m em 9 s
      final b = _off(_a, 50, 0);
      expect(_d(b, m.positionAt(_s(10 + 9.5))!), closeTo(150, .5));
      expect(_d(b, m.positionAt(_s(10 + 12))!), closeTo(150, .5));
      expect(m.needsFrames(_s(10 + 9.5)), isFalse);
    });

    test('sinal perdido (sem posicao ha kGpsStaleSeconds) volta para a posicao real', () {
      final m = _moving(speedKmh: 30);
      final b = _off(_a, 50, 0);
      // Parada no teto, esperando: acorda quando a posicao fica velha.
      expect(m.nextChangeAt(_s(10 + 15)), _s(10 + kGpsStaleSeconds));
      expect(m.needsFrames(_s(10 + kGpsStaleSeconds + .4)), isTrue);
      final back = _d(b, m.positionAt(_s(10 + kGpsStaleSeconds + .4))!);
      expect(back, greaterThan(0));
      expect(back, lessThan(100));
      expect(m.positionAt(_s(10 + kGpsStaleSeconds + 1)), b);
      expect(m.needsFrames(_s(10 + kGpsStaleSeconds + 1)), isFalse);
      expect(m.nextChangeAt(_s(10 + kGpsStaleSeconds + 1)), isNull);
    });

    test('nao projeta com posicao anterior velha (rumo sem confianca)', () {
      final m = VehicleMotion();
      m.onFix(_a, 20, Duration.zero);
      final b = _off(_a, 50, 0);
      m.onFix(b, 20, _s(kGpsStaleSeconds + 1));
      expect(m.heading, isNull);
      expect(m.projecting, isFalse);
      expect(m.positionAt(_s(kGpsStaleSeconds + 6)), b);
    });

    test('teto de tempo nunca passa do limite de sinal perdido', () {
      final m = VehicleMotion(stale: _s(5));
      final b = _off(_a, 20, 0);
      m.onFix(_a, 18, Duration.zero);
      m.onFix(b, 18, _s(4));
      expect(m.projecting, isTrue);
      // 5 m/s por no maximo 5 s (nao 12 s).
      expect(_d(b, m.positionAt(_s(4 + 4.9))!), closeTo(24.5, .5));
      expect(_d(b, m.positionAt(_s(4 + 5))!), closeTo(25, .5));
      expect(m.positionAt(_s(4 + 5 + 1)), b);
    });

    test('posicao da ficha (reset) nao da rumo; jitter < 2 m tambem nao', () {
      final m = VehicleMotion()..reset(_a, Duration.zero);
      m.onFix(_off(_a, 50, 0), 20, _s(1));
      expect(m.projecting, isFalse);

      final j = VehicleMotion();
      j.onFix(_a, 20, Duration.zero);
      j.onFix(_off(_a, 1.5, 0), 20, _s(10));
      expect(j.projecting, isFalse);
    });

    test('reduzir movimento: pula direto para a real, sem projetar', () {
      final m = VehicleMotion();
      m.onFix(_a, 20, Duration.zero, animate: false);
      final b = _off(_a, 50, 0);
      m.onFix(b, 20, _s(10), animate: false);
      expect(m.positionAt(_s(10)), b);
      expect(m.positionAt(_s(15)), b);
      expect(m.projecting, isFalse);
      expect(m.needsFrames(_s(10)), isFalse);
    });

    test('salto grande (> 500 m) vai direto, sem animar', () {
      final m = VehicleMotion()..reset(_a, Duration.zero);
      final far = _off(_a, 800, 0);
      m.onFix(far, 0, _s(1));
      expect(m.positionAt(_s(1)), far);
    });

    test('sem nenhuma posicao: nada a desenhar', () {
      final m = VehicleMotion();
      expect(m.positionAt(_s(1)), isNull);
      expect(m.needsFrames(_s(1)), isFalse);
    });
  });

  group('corrida: marcador suave so no visual', () {
    late FakeRealtime rt;
    late Duration now;

    Future<void> pumpRide(WidgetTester t, {bool reduceMotion = false}) async {
      tallScreen(t);
      rt = FakeRealtime();
      now = Duration.zero;
      Widget app = testApp(
        ProviderScope(overrides: [mapEnabledProvider.overrideWithValue(true)], child: const RideScreen()),
        overrides: [
          backendProvider.overrideWithValue(_RideBackend()),
          realtimeFactoryProvider.overrideWithValue(() => rt),
          locationServiceProvider.overrideWithValue(FakeLocation()),
          rentalTrackProvider.overrideWith((ref, id) async => const <LatLng>[]),
          motionClockProvider.overrideWithValue(() => now),
        ],
      );
      if (reduceMotion) app = MediaQuery(data: const MediaQueryData(disableAnimations: true), child: app);
      await t.pumpWidget(app);
      await t.pump();
      await t.pump(const Duration(milliseconds: 50));
      await t.pump(const Duration(milliseconds: 50));
    }

    LatLng marker(WidgetTester t) => t
        .widget<MarkerLayer>(find.byKey(const Key('ride-markers')))
        .markers
        .firstWhere((m) => m.key == const Key('ride-vehicle-marker'))
        .point;

    List<LatLng> route(WidgetTester t) => t.widget<DrawnPolyline>(find.byKey(const Key('ride-route'))).points;

    Future<void> emit(WidgetTester t, LatLng p, double speed) async {
      rt.emit(VehiclePositionEvent(lat: p.latitude, lng: p.longitude, speedKmh: speed, batteryPct: 70, speedLimitKmh: 32));
      await t.pump();
      await t.pump(const Duration(milliseconds: 16));
    }

    testWidgets('marcador anima e projeta adiante; trajeto e velocidade ficam com a posicao real', (t) async {
      await pumpRide(t);
      final start = const LatLng(-23.56, -46.65); // ficha da moto
      expect(marker(t), start);

      final p1 = _off(start, 30, 0);
      await emit(t, p1, 18);
      // Acabou de chegar: o marcador ainda esta onde estava (anima a partir dali).
      expect(_d(marker(t), start), lessThan(.01));
      now = _s(1);
      await t.pump(const Duration(milliseconds: 16));
      expect(_d(marker(t), p1), lessThan(.01)); // sem rumo ainda (a ficha nao conta)

      now = _s(10);
      final p2 = _off(p1, 50, 0);
      await emit(t, p2, 18);
      now = _s(15);
      await t.pump(const Duration(milliseconds: 16));
      // 5 s a 18 km/h (5 m/s) adiante da ultima real.
      expect(_d(p2, marker(t)), closeTo(25, 1));
      // O que vale para regra continua sendo a posicao real.
      expect(route(t).last, p2);
      expect(find.text('18'), findsWidgets);

      await t.pumpWidget(const SizedBox());
    });

    testWidgets('reduzir movimento: o marcador pula direto para a posicao real', (t) async {
      await pumpRide(t, reduceMotion: true);
      final p1 = _off(const LatLng(-23.56, -46.65), 30, 0);
      await emit(t, p1, 18);
      expect(marker(t), p1);
      now = _s(10);
      final p2 = _off(p1, 50, 0);
      await emit(t, p2, 18);
      expect(marker(t), p2);
      now = _s(15);
      await t.pump(const Duration(milliseconds: 16));
      expect(marker(t), p2);

      await t.pumpWidget(const SizedBox());
    });
  });
}
