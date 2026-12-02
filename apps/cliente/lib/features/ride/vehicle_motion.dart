import 'package:flutter/animation.dart' show Curve;
import 'package:latlong2/latlong.dart';
import 'package:volti_flutter/volti_flutter.dart' show VoltiMotion;

import 'ride_data.dart' show kGpsStaleSeconds, kSafeLockSpeedKmh;

const _distance = Distance(roundResult: false);

/// Posicao **so visual** do marcador da moto na corrida. O rastreador (J16) manda
/// `vehicle.position` a cada ~10 s; sem isto o marcador fica parado e pula.
///
/// - Posicao real nova ([onFix]): anima do ponto exibido ate ela em [correction].
/// - Com a moto andando (>= [minSpeedKmh]) projeta adiante (dead reckoning) no rumo
///   entre as duas ultimas posicoes reais, com a velocidade recebida, por no maximo
///   [maxProjection] ou [maxProjectionMeters]. A animacao da correcao mira o ponto
///   projetado (que anda), entao nao ha tranco no fim dela.
/// - Sem rumo confiavel (posicao anterior velha, ou as duas a menos de
///   [minHeadingMeters]), moto parada ou sem animacao: nada de projecao.
/// - Sem `vehicle.position` ha [stale] (o mesmo limite do aviso "Sem sinal de GPS"):
///   volta para a ultima posicao real.
///
/// Nada aqui alimenta regra (zona, distancia, avisos, trajeto): a tela usa a
/// posicao real para isso. O tempo e monotonico (ex.: `Stopwatch.elapsed`).
class VehicleMotion {
  VehicleMotion({
    this.correction = const Duration(milliseconds: 800),
    this.maxProjection = const Duration(seconds: 12),
    this.maxProjectionMeters = 150,
    this.stale = const Duration(seconds: kGpsStaleSeconds),
    this.minSpeedKmh = kSafeLockSpeedKmh,
    this.minHeadingMeters = 2,
    this.maxAnimatedJumpMeters = 500,
    this.curve = VoltiMotion.easeOut,
  });

  /// Duracao da animacao ate a posicao real (e da volta a ela com o sinal perdido).
  final Duration correction;

  /// Teto de tempo da projecao depois da ultima posicao real.
  final Duration maxProjection;

  /// Teto de distancia da projecao a partir da ultima posicao real.
  final double maxProjectionMeters;

  /// Posicao real mais velha que isto nao e projetada (e nao da rumo).
  final Duration stale;

  /// Abaixo desta velocidade a moto e tratada como parada: sem projecao.
  final double minSpeedKmh;

  /// Deslocamento minimo entre as duas ultimas posicoes reais para confiar no rumo.
  final double minHeadingMeters;

  /// Salto maior que isto (ex.: primeira posicao longe da ficha) vai direto, sem animar.
  final double maxAnimatedJumpMeters;

  final Curve curve;

  LatLng? _real;

  /// Quando chegou a posicao real; `null` = posicao de origem desconhecida (ficha).
  Duration? _realAt;
  Duration _fixAt = Duration.zero;
  LatLng? _from;
  bool _animate = false;
  double? _heading;
  double _speedMps = 0;

  /// Ultima posicao real (a que vale para regras).
  LatLng? get real => _real;

  /// Rumo (graus, 0 = norte, sentido horario) entre as duas ultimas posicoes reais,
  /// ou `null` sem rumo confiavel.
  double? get heading => _heading;

  /// A ultima posicao real esta sendo projetada adiante.
  bool get projecting => _speedMps > 0;

  /// Posicao inicial (ficha da moto), sem animar e sem servir de origem para o rumo
  /// (a hora dela e desconhecida).
  void reset(LatLng p, Duration now) {
    _real = p;
    _realAt = null;
    _fixAt = now;
    _from = p;
    _animate = false;
    _heading = null;
    _speedMps = 0;
  }

  /// Chegou uma posicao real ([p], [speedKmh]) no instante [now]. [animate] falso
  /// (reduzir movimento) pula direto para ela, sem projecao.
  void onFix(LatLng p, double speedKmh, Duration now, {bool animate = true}) {
    final shown = positionAt(now) ?? p;
    final prev = _real;
    final prevAt = _realAt;
    double? heading;
    if (prev != null && prevAt != null && now - prevAt <= stale && _distance(prev, p) >= minHeadingMeters) {
      heading = bearingBetween(prev, p);
    }
    _real = p;
    _realAt = now;
    _fixAt = now;
    _heading = heading;
    final jump = _distance(shown, p);
    _animate = animate && jump > 0.01 && jump <= maxAnimatedJumpMeters;
    _from = _animate ? shown : p;
    _speedMps = animate && heading != null && speedKmh >= minSpeedKmh ? speedKmh / 3.6 : 0;
  }

  /// Posicao a desenhar no instante [now] (`null` antes da primeira posicao).
  LatLng? positionAt(Duration now) {
    final real = _real;
    if (real == null) return null;
    final dt = _since(now);
    if (projecting && dt >= stale) {
      // Sinal perdido: volta da ponta projetada para a ultima posicao real.
      if (correction <= Duration.zero) return real;
      final u = (dt - stale).inMicroseconds / correction.inMicroseconds;
      if (u >= 1) return real;
      return _lerp(_projected(stale), real, curve.transform(u));
    }
    final target = _projected(dt);
    if (_animate && dt < correction) {
      return _lerp(_from!, target, curve.transform(dt.inMicroseconds / correction.inMicroseconds));
    }
    return target;
  }

  /// A posicao exibida ainda muda continuamente em [now] (a tela pede quadros).
  bool needsFrames(Duration now) {
    if (_real == null) return false;
    final dt = _since(now);
    if (_animate && dt < correction) return true;
    if (!projecting) return false;
    if (dt < _projectionEnd) return true;
    return dt >= stale && dt < stale + correction;
  }

  /// Proximo instante (depois de [now]) em que a posicao volta a mudar sem nova
  /// posicao real (a volta para a real com o sinal perdido), ou `null`.
  Duration? nextChangeAt(Duration now) {
    if (!projecting) return null;
    final at = _fixAt + stale;
    return at > now ? at : null;
  }

  Duration _since(Duration now) {
    final dt = now - _fixAt;
    return dt.isNegative ? Duration.zero : dt;
  }

  /// Instante (desde a posicao real) em que a projecao bate um dos tetos.
  Duration get _projectionEnd {
    var end = maxProjection < stale ? maxProjection : stale;
    final byDistance = Duration(microseconds: (maxProjectionMeters / _speedMps * 1e6).round());
    if (byDistance < end) end = byDistance;
    return end;
  }

  LatLng _projected(Duration dt) {
    final real = _real!;
    if (!projecting) return real;
    final t = dt < _projectionEnd ? dt : _projectionEnd;
    final meters = _speedMps * t.inMicroseconds / 1e6;
    final capped = meters > maxProjectionMeters ? maxProjectionMeters : meters;
    if (capped <= 0) return real;
    return _distance.offset(real, capped, _heading!);
  }

  static LatLng _lerp(LatLng a, LatLng b, double t) =>
      LatLng(a.latitude + (b.latitude - a.latitude) * t, a.longitude + (b.longitude - a.longitude) * t);

  /// Rumo de [a] para [b] em graus, 0..360 (0 = norte, 90 = leste).
  static double bearingBetween(LatLng a, LatLng b) {
    final d = _distance.bearing(a, b);
    return d < 0 ? d + 360 : d;
  }
}
