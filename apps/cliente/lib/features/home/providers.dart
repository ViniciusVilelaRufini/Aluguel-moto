import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:latlong2/latlong.dart';
import 'package:volti_api/volti_api.dart';

import '../../core/backend.dart';
import '../../core/services.dart';
import '../../core/session.dart';

/// Centro de Sao Paulo quando a localizacao nao esta disponivel.
const fallbackCenter = LatLng(-23.5614, -46.6559);

/// Posicao do cliente. So consulta depois do aceite do consentimento de localizacao e nunca
/// abre o dialogo do sistema sozinha (o pedido vem da tela, depois da explicacao).
final userLocationProvider = FutureProvider<LatLng?>((ref) async {
  final consent = ref.watch(sessionProvider.select((s) => s.value?.locationConsent ?? false));
  if (!consent) return null;
  return ref.watch(locationServiceProvider).currentPosition();
});

/// Ha mensagem do suporte nao lida (bolinha do sino). Falha = sem bolinha.
final supportUnreadProvider = FutureProvider.autoDispose<bool>((ref) async {
  try {
    final list = await ref.watch(backendProvider).conversations();
    return list.any((c) => (c.unreadCount ?? 0) > 0);
  } catch (_) {
    return false;
  }
});

final zonesProvider = FutureProvider.autoDispose<List<GeoZone>>((ref) => ref.watch(backendProvider).zones());

final currentReservationProvider = FutureProvider.autoDispose<Reservation?>((ref) => ref.watch(backendProvider).currentReservation());

/// `GET /rentals/current` (aluguel + troca na estacao em andamento). Para
/// recarregar, invalide este (o [currentRentalProvider] deriva dele).
final currentRentalStateProvider = FutureProvider.autoDispose<CurrentRentalState>((ref) => ref.watch(backendProvider).currentRentalState());

final currentRentalProvider = FutureProvider.autoDispose<Rental?>((ref) async => (await ref.watch(currentRentalStateProvider.future)).rental);

/// Reserva que o app acabou de criar (`POST /reservations`): a resposta traz o
/// `pickupCode` do QR. A tela da reserva usa enquanto o GET carrega ou quando
/// ele vier sem o codigo.
final createdReservationProvider = NotifierProvider<CreatedReservationNotifier, Reservation?>(CreatedReservationNotifier.new);

class CreatedReservationNotifier extends Notifier<Reservation?> {
  @override
  Reservation? build() {
    // Some ao trocar de conta.
    ref.watch(sessionProvider.select((s) => s.value?.customer?.id));
    return null;
  }

  void set(Reservation? r) => state = r;
}
