import 'dart:async';

import 'package:flutter/foundation.dart' show ValueNotifier;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';
import 'package:volti_api/volti_api.dart';
import 'package:volti_flutter/volti_flutter.dart';

import '../../core/backend.dart';
import '../../core/services.dart';

/// Trajeto ja gravado do aluguel (`GET /rentals/{id}/track`), para a rota da
/// corrida continuar desenhada depois de reabrir o app. Os pontos novos vem
/// dos eventos `vehicle.position`. Fora da API real (fakes de teste) fica vazio.
final rentalTrackProvider = FutureProvider.autoDispose.family<List<LatLng>, String>((ref, rentalId) async {
  if (ref.watch(backendProvider) is! ApiBackend) return const [];
  final api = ref.watch(apiClientProvider);
  final track = (await api.getRentalsApi().getRentalTrack(id: rentalId)).data;
  return [for (final p in track?.points ?? const <TrackPoint>[]) LatLng(p.lat, p.lng)];
});

/// Eventos de tempo real da corrida repassados as telas abertas por cima dela
/// (devolucao): reusam o socket da corrida, sem abrir outro.
final rideEventBusProvider = Provider<StreamController<RealtimeEvent>>((ref) {
  final c = StreamController<RealtimeEvent>.broadcast();
  ref.onDispose(c.close);
  return c;
});

/// Socket da corrida para as telas abertas por cima dela (troca na estacao):
/// [open] enquanto alguma [RideScreen] esta montada (ela soma no `initState`
/// e subtrai no `dispose`) e [connected] com o estado da conexao dela.
class RideRealtimeLink {
  int openCount = 0;
  final connected = ValueNotifier<bool>(true);
  bool get open => openCount > 0;
}

final rideRealtimeLinkProvider = Provider<RideRealtimeLink>((ref) {
  final link = RideRealtimeLink();
  ref.onDispose(link.connected.dispose);
  return link;
});

/// Quantas telas de devolucao estao abertas sobre a corrida. A [ReturnScreen]
/// soma no `initState` e subtrai no `dispose`; a corrida le na hora do evento
/// (sem rebuild) para deixar o fim do aluguel com a devolucao.
class ReturnScreensOpen {
  int count = 0;
  bool get any => count > 0;
}

final returnScreensOpenProvider = Provider<ReturnScreensOpen>((ref) => ReturnScreensOpen());

/// Quanto tempo as zonas ficam em cache entre telas (corrida, devolucao).
const kZonesTtl = Duration(minutes: 5);

/// Zonas (`GET /zones`) compartilhadas pela corrida e pela devolucao, com cache
/// de [kZonesTtl]: sair da corrida e abrir a devolucao nao busca de novo. Erro
/// nao fica em cache.
final sharedZonesProvider = FutureProvider.autoDispose<List<GeoZone>>((ref) async {
  final link = ref.keepAlive();
  final ttl = Timer(kZonesTtl, link.close);
  ref.onDispose(ttl.cancel);
  try {
    return await ref.watch(backendProvider).zones();
  } catch (_) {
    link.close();
    rethrow;
  }
});

/// Contato de emergencia salvo na Conta (`Customer.emergencyContactName/Phone`).
class EmergencyContact {
  const EmergencyContact(this.name, this.phone);
  final String name;
  final String phone;
}

/// null = nenhum contato salvo. O formulario fica na Conta.
final emergencyContactProvider = FutureProvider.autoDispose<EmergencyContact?>((ref) async {
  final c = (await ref.watch(backendProvider).me()).customer;
  final name = c?.emergencyContactName?.trim() ?? '';
  final phone = c?.emergencyContactPhone?.trim() ?? '';
  if (phone.isEmpty) return null;
  return EmergencyContact(name.isEmpty ? phone : name, phone);
});

/// Plano do aluguel (tarifa por unidade e da pausa).
final rentalPlanProvider = FutureProvider.autoDispose.family<PricingPlan?, PlanCode>((ref, code) async {
  final plans = await ref.watch(backendProvider).plans();
  for (final p in plans) {
    if (p.code == code) return p;
  }
  return null;
});

/// Mensagem pt-BR do ultimo evento do sistema na linha do tempo do aluguel
/// (ex.: "A moto não parou; pare e peça a pausa de novo."), ou `null`.
String? lastSystemMessage(Iterable<RentalEvent> events) {
  RentalEvent? last;
  for (final e in events) {
    if (e.actorType != ActorType.system || (e.message ?? '').trim().isEmpty) continue;
    if (last == null || !e.at.isBefore(last.at)) last = e;
  }
  return last?.message?.trim();
}

/// Segundos sem `vehicle.position` (com o aluguel ativo) ate a corrida avisar
/// "Sem sinal de GPS da moto" e trocar a velocidade por "—". A moto manda
/// posicao a cada 5-10 s em aluguel.
const kGpsStaleSeconds = 30;

/// Relogio monotonico da animacao do marcador da moto (`VehicleMotion`). Os testes
/// trocam por um relogio controlado.
final motionClockProvider = Provider<Duration Function()>((ref) {
  final sw = Stopwatch()..start();
  return () => sw.elapsed;
});

/// Velocidade abaixo da qual a trava segura corta (CLAUDE.md: travar so abaixo
/// de 3 km/h).
const kSafeLockSpeedKmh = 3.0;

/// Teto do "Pausando… mantenha a moto parada" depois de pedir a pausa: a trava
/// de um rastreador so rele espera a moto parar. Termina antes com a primeira
/// `vehicle.position` abaixo de [kSafeLockSpeedKmh] (o cliente nao recebe o
/// estado da trava; e o sinal mais limpo que o app tem).
const kPausePendingWindow = Duration(seconds: 30);

/// Releitura da ficha da moto (`gpsSleep`) enquanto a pausa espera a trava.
const kGpsSleepPollInterval = Duration(seconds: 10);

/// Antecedencia do aviso do fim do periodo pre-pago do balcao (mesma janela do
/// push `rental.prepaid_ending`).
const kPrepaidEndingWarning = Duration(hours: 1);

/// Fase do periodo pre-pago no balcao: [running] ate 1 h antes do fim, [ending]
/// na ultima hora e [over] a partir de `prepaidUntil` (o excedente e acertado no galpao).
enum PrepaidPhase { running, ending, over }

/// `null` = aluguel sem periodo pre-pago (fora do balcao).
PrepaidPhase? prepaidPhase(DateTime? prepaidUntil, DateTime now) {
  if (prepaidUntil == null) return null;
  final until = prepaidUntil.toUtc();
  final t = now.toUtc();
  if (!t.isBefore(until)) return PrepaidPhase.over;
  if (!t.isBefore(until.subtract(kPrepaidEndingWarning))) return PrepaidPhase.ending;
  return PrepaidPhase.running;
}

/// Valor pago no balcao pelo periodo (linha `counter_prepaid` do `breakdown`, negativa), ou
/// `null` sem a linha.
int? counterPrepaidCents(Rental r) {
  for (final line in r.breakdown?.lines ?? const <PriceLine>[]) {
    if (line.code == 'counter_prepaid') return line.amountCents.abs();
  }
  return null;
}
