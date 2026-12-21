import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:latlong2/latlong.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:volti_api/volti_api.dart';
import 'package:volti_flutter/volti_flutter.dart';

import '../../core/backend.dart';
import '../../core/errors.dart';
import '../../core/flash.dart';
import '../../core/geo.dart';
import '../../core/widgets.dart';
import '../ride/ride_screen.dart';

final receiptProvider = FutureProvider.autoDispose.family<Receipt, String>((ref, id) => ref.watch(backendProvider).receipt(id));

/// Fim da corrida: trajeto e avaliacao. Nunca mostra km rodados, tempo nem valores
/// (app sem valores, 2026-12-21: o acerto e no balcao). `GET /rentals/{id}/receipt`
/// so fornece o trajeto e confirma que a corrida terminou.
class SummaryScreen extends ConsumerStatefulWidget {
  const SummaryScreen({super.key, required this.rentalId});
  final String rentalId;
  @override
  ConsumerState<SummaryScreen> createState() => _SummaryScreenState();
}

class _SummaryScreenState extends ConsumerState<SummaryScreen> {
  int _stars = 0;
  bool _rated = false;
  final _comment = TextEditingController();

  @override
  void dispose() {
    _comment.dispose();
    super.dispose();
  }

  Future<void> _rate() async {
    final l = context.l;
    final comment = _comment.text.trim();
    try {
      await ref.read(backendProvider).rate(widget.rentalId, _stars, comment.isEmpty ? null : comment);
      VoltiHaptics.tap();
      if (mounted) setState(() => _rated = true);
    } catch (e) {
      if (mounted) VoltiToast.show(context, failureText(l, e), tone: VoltiToastTone.danger);
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final receipt = ref.watch(receiptProvider(widget.rentalId));
    // Haptica de sucesso junto com o check, uma vez quando o recibo chega.
    ref.listen(receiptProvider(widget.rentalId), (prev, next) {
      if (prev?.hasValue != true && next.hasValue) VoltiHaptics.success();
    });
    return Scaffold(
      // Aberto pelo historico (ha tela atras): voltar redondo. No fim da corrida (go) so "Concluir".
      appBar: AppBar(
        automaticallyImplyLeading: false,
        leading: Navigator.of(context).canPop() ? const VoltiBackLeading() : null,
        title: Text(l.summaryTitle, style: VoltiTypography.heading),
      ),
      // Concluir fixo no rodape: os toasts (SnackBar) ficam acima dele, nunca sobre o botao.
      bottomNavigationBar: receipt.hasValue
          ? SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(VoltiSpacing.screenGutter, VoltiSpacing.s8, VoltiSpacing.screenGutter, VoltiSpacing.s12),
                child: VoltiButton(
                  key: const Key('summary-finish'),
                  label: l.finishSummary,
                  size: VoltiButtonSize.lg,
                  fullWidth: true,
                  onPressed: () {
                    // O mapa mostra o agradecimento (design: toast no mapa, H8).
                    ref.read(flashProvider.notifier).show(l.thanksForRiding);
                    context.go('/home');
                  },
                ),
              ),
            )
          : null,
      body: SafeArea(
        child: receipt.error is AppFailure && (receipt.error! as AppFailure).slug == 'rental-not-active'
            // Corrida ainda aberta: aviso neutro (nao e erro, tentar de novo nao muda nada).
            ? VoltiEmptyState(
                icon: LucideIcons.receipt,
                title: l.rentalInProgress,
                message: l.receiptAfterRideEnds,
                actionLabel: l.backToRide,
                actionIcon: LucideIcons.motorbike,
                onAction: () => context.go('/ride'),
              )
            : AsyncView<Receipt>(
                value: receipt,
                onRetry: () => ref.invalidate(receiptProvider(widget.rentalId)),
                data: (r) {
                  final pts = [for (final p in r.track ?? const <TrackPoint>[]) LatLng(p.lat, p.lng)];
                  final mapOn = ref.watch(mapEnabledProvider);
                  return ListView(
                    padding: const EdgeInsets.all(VoltiSpacing.screenGutter),
                    children: VoltiStagger.wrap([
                      Row(
                        children: [
                          const VoltiSuccessCheck(size: 56),
                          const SizedBox(width: 14),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Semantics(header: true, child: Text(l.rideFinished, style: VoltiTypography.title)),
                                Text(
                                  l.rideFinishedText,
                                  key: const Key('receipt-finished-text'),
                                  style: VoltiTypography.body.copyWith(color: Theme.of(context).colorScheme.onSurfaceVariant),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: VoltiSpacing.s16),
                      if (mapOn && pts.isNotEmpty)
                        Builder(
                          builder: (context) {
                            // Trajeto enquadrado, com pins de inicio e fim; moto parada (< 20 m)
                            // mostra so o pin, em zoom de rua.
                            final cam = trackCamera(pts);
                            return ClipRRect(
                              borderRadius: VoltiRadii.rLg,
                              child: SizedBox(
                                key: const Key('receipt-map'),
                                height: 200,
                                child: VoltiMap(
                                  center: cam.center,
                                  zoom: cam.zoom,
                                  interactive: false,
                                  embedded: true,
                                  layers: [
                                    if (cam.path) DrawnPolyline(points: pts, color: VoltiColors.brand),
                                    MarkerLayer(
                                      markers: [
                                        if (cam.path) Marker(key: const Key('receipt-start'), point: pts.first, width: 20, height: 20, child: const _TrackPin(VoltiColors.brand)),
                                        Marker(key: const Key('receipt-end'), point: pts.last, width: 24, height: 24, child: const _TrackPin(VoltiColors.ink900)),
                                      ],
                                    ),
                                  ],
                                ),
                              ),
                            );
                          },
                        ),
                      SectionTitle(l.rateRideTrip),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          for (var i = 1; i <= 5; i++)
                            IconButton(
                              tooltip: l.starsLabel(i),
                              onPressed: _rated
                                  ? null
                                  : () {
                                      VoltiHaptics.selection();
                                      setState(() => _stars = i);
                                    },
                              icon: i <= _stars
                                  // Estrelas marcadas fazem pop em cascata (50 ms entre elas).
                                  ? VoltiCheckPop(
                                      key: ValueKey('star-$i'),
                                      delay: Duration(milliseconds: (i - 1) * 50),
                                      duration: const Duration(milliseconds: 380),
                                      child: const Icon(Icons.star_rounded, size: 36, color: VoltiColors.sun400),
                                    )
                                  : const Icon(Icons.star_outline_rounded, size: 36, color: VoltiColors.ink300),
                            ),
                        ],
                      ),
                      if (_stars > 0 && !_rated) ...[
                        TextField(
                          controller: _comment,
                          maxLength: 500,
                          maxLines: 2,
                          minLines: 1,
                          decoration: InputDecoration(hintText: l.ratingCommentHint, counterText: ''),
                        ),
                        const SizedBox(height: VoltiSpacing.s8),
                        VoltiButton(label: l.sendRating, variant: VoltiButtonVariant.secondary, fullWidth: true, onPressed: _rate),
                      ],
                      if (_rated)
                        Center(
                          child: VoltiEnter.pop(
                            child: Row(
                              mainAxisSize: MainAxisSize.min,
                              children: [
                                Icon(LucideIcons.circleCheck, size: 18, color: context.palette.successInk),
                                const SizedBox(width: 6),
                                Flexible(
                                  child: Text(l.thanksRating, style: VoltiTypography.bodyStrong.copyWith(color: context.palette.successInk)),
                                ),
                              ],
                            ),
                          ),
                        ),
                    ]),
                  );
                },
              ),
      ),
    );
  }
}

/// Pino redondo de inicio/fim do trajeto no recibo.
class _TrackPin extends StatelessWidget {
  const _TrackPin(this.color);
  final Color color;
  @override
  Widget build(BuildContext context) => Container(
    decoration: BoxDecoration(
      color: color,
      shape: BoxShape.circle,
      border: Border.all(color: Colors.white, width: 3),
      boxShadow: VoltiShadows.shadow2,
    ),
  );
}
