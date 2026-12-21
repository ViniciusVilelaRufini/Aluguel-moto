import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:volti_api/volti_api.dart';
import 'package:volti_flutter/volti_flutter.dart';

import '../../core/clock.dart';
import '../../core/geo.dart';
import '../../core/widgets.dart';
import 'account_common.dart';

/// Historico de corridas (sem valores nem duracao: app sem valores, 2026-12-21).
/// Com [pick], abre no modo "escolha a corrida" para abrir sinistro.
class HistoryScreen extends ConsumerWidget {
  const HistoryScreen({super.key, this.pick = false});
  final bool pick;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l;
    final now = ref.watch(clockProvider)();
    return VoltiScaffold(
      title: pick ? l.historyPickTitle : l.historyTitle,
      body: AsyncView<List<Rental>>(
        value: ref.watch(historyProvider),
        onRetry: () => ref.invalidate(historyProvider),
        loading: (_) => accountListSkeleton(l.loading),
        data: (list) {
          final rentals = list.where((r) => !pick || r.status == RentalStatus.ended || r.status == RentalStatus.forceEnded).toList();
          if (rentals.isEmpty) {
            return VoltiEmptyState(
              icon: LucideIcons.history,
              title: l.historyEmptyTitle,
              message: l.historyEmpty,
              actionLabel: l.goToMap,
              actionIcon: LucideIcons.map,
              onAction: () => context.go('/home'),
            );
          }
          return VoltiRefresh(
            onRefresh: () => ref.refresh(historyProvider.future),
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(VoltiSpacing.screenGutter),
              children: [
                if (pick)
                  Padding(
                    padding: const EdgeInsets.only(bottom: VoltiSpacing.s12),
                    child: Text(l.historyPickHint, style: VoltiTypography.body),
                  ),
                // Cascata so nos primeiros itens (lista pode ser longa).
                ...VoltiStagger.wrap([
                  for (final r in rentals.take(8)) _row(context, r, now),
                ]),
                for (final r in rentals.skip(8)) _row(context, r, now),
              ],
            ),
          );
        },
      ),
    );
  }

  /// Placa no titulo e a data de inicio ("03/11 21:59") embaixo. Em andamento: selo.
  Widget _row(BuildContext context, Rental r, DateTime now) {
    final l = context.l;
    final ongoing = isRentalOngoing(r);
    return ListRow(
      title: r.vehicleCode,
      icon: LucideIcons.motorbike,
      subtitle: formatShortDateTimeSp(r.startedAt, now),
      badge: ongoing ? VoltiBadge(l.rentalOngoingBadge, tone: VoltiBadgeTone.info, size: VoltiBadgeSize.sm) : null,
      trailing: ListRowTrailing.chevron,
      onTap: () => RentalActionsSheet.show(context, r, pick: pick),
    );
  }
}

/// Aluguel ainda nao encerrado (ativo, pausado ou encerrando): sem resumo nem sinistro.
bool isRentalOngoing(Rental r) =>
    r.status == RentalStatus.active || r.status == RentalStatus.paused || r.status == RentalStatus.ending;

/// Acoes de uma corrida: resumo (trajeto e avaliacao) e sinistro.
/// Corrida em andamento: so "Voltar a corrida".
class RentalActionsSheet extends StatelessWidget {
  const RentalActionsSheet({super.key, required this.rental, required this.onAction, this.pick = false});
  final Rental rental;
  final bool pick;
  final void Function(String action) onAction;

  static Future<void> show(BuildContext context, Rental r, {bool pick = false}) async {
    final action = await VoltiBottomSheet.show<String>(
      context,
      builder: (ctx) => RentalActionsSheet(rental: r, pick: pick, onAction: (a) => Navigator.of(ctx).pop(a)),
    );
    if (!context.mounted) return;
    switch (action) {
      case 'ride':
        context.go('/ride');
      case 'receipt':
        context.push('/summary/${r.id}');
      case 'claim':
        context.push('/account/claim/${r.id}');
    }
  }

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    return Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Semantics(header: true, child: Text(rental.vehicleCode, style: VoltiTypography.heading)),
      const SizedBox(height: VoltiSpacing.s4),
      Text(formatDateTimeSp(rental.startedAt), style: VoltiTypography.caption),
      const SizedBox(height: VoltiSpacing.s16),
      if (isRentalOngoing(rental))
        VoltiButton(label: l.backToRide, icon: LucideIcons.motorbike, fullWidth: true, onPressed: () => onAction('ride'))
      else ...[
      if (!pick) ...[
        VoltiButton(label: l.viewReceipt, icon: LucideIcons.receipt, fullWidth: true, onPressed: () => onAction('receipt')),
        const SizedBox(height: 8),
      ],
      VoltiButton(
          label: l.openClaim,
          icon: LucideIcons.shieldAlert,
          variant: VoltiButtonVariant.secondary,
          fullWidth: true,
          onPressed: () => onAction('claim')),
      ],
    ]);
  }
}
