import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:volti_api/volti_api.dart';
import 'package:volti_flutter/volti_flutter.dart';

import '../../core/geo.dart';
import '../../core/widgets.dart';
import 'account_common.dart';

// ---------------------------------------------------------------------------
// Minhas solicitacoes: sinistros com o status (a contestacao saiu do app:
// o app do cliente nao trata de valores, 2026-12-21)
// ---------------------------------------------------------------------------

class RequestsScreen extends ConsumerWidget {
  const RequestsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final l = context.l;
    return VoltiScaffold(
      title: l.requestsTitle,
      bottom: VoltiButton(
        label: l.requestsNew,
        icon: LucideIcons.plus,
        size: VoltiButtonSize.lg,
        fullWidth: true,
        onPressed: () => context.push('/account/history?pick=1'),
      ),
      body: VoltiRefresh(
        onRefresh: () async {
          ref.invalidate(claimsProvider);
          await ref.read(claimsProvider.future);
        },
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(VoltiSpacing.screenGutter),
          children: [
            SectionTitle(l.requestsClaims),
            AsyncView<List<Claim>>(
              value: ref.watch(claimsProvider),
              onRetry: () => ref.invalidate(claimsProvider),
              loading: (_) => VoltiSkeleton.list(rows: 2, label: l.loading),
              data: (list) => list.isEmpty
                  ? Text(l.requestsClaimsEmpty, style: VoltiTypography.body)
                  : Column(children: [
                      for (final c in list)
                        _RequestRow(
                          icon: LucideIcons.shieldAlert,
                          title: claimTypeLabel(context, c.type),
                          subtitle: c.statusNote == null
                              ? formatDateTimeSp(c.createdAt)
                              : '${formatDateTimeSp(c.createdAt)} · ${c.statusNote}',
                          status: claimStatusLabel(context, c.status),
                          tone: switch (c.status) {
                            ClaimStatus.approved || ClaimStatus.paid => VoltiBadgeTone.success,
                            ClaimStatus.rejected => VoltiBadgeTone.danger,
                            ClaimStatus.underReview => VoltiBadgeTone.info,
                            _ => VoltiBadgeTone.neutral,
                          },
                        ),
                    ]),
            ),
          ],
        ),
      ),
    );
  }
}

String claimTypeLabel(BuildContext context, ClaimType t) {
  final l = context.l;
  return switch (t) {
    ClaimType.accident => l.claimAccident,
    ClaimType.theft => l.claimTheft,
    ClaimType.damage => l.claimDamage,
    _ => l.claimInjury,
  };
}

String claimStatusLabel(BuildContext context, ClaimStatus s) {
  final l = context.l;
  return switch (s) {
    ClaimStatus.underReview => l.statusUnderReview,
    ClaimStatus.approved => l.statusApproved,
    ClaimStatus.rejected => l.statusRejected,
    ClaimStatus.paid => l.statusPaid,
    _ => l.statusSubmitted,
  };
}

class _RequestRow extends StatelessWidget {
  const _RequestRow({required this.icon, required this.title, required this.subtitle, required this.status, required this.tone});
  final IconData icon;
  final String title;
  final String subtitle;
  final String status;
  final VoltiBadgeTone tone;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(bottom: VoltiSpacing.s4),
        child: Row(children: [
          Expanded(child: ListRow(title: title, subtitle: subtitle, icon: icon, trailing: ListRowTrailing.none)),
          VoltiBadge(status, tone: tone, size: VoltiBadgeSize.sm),
          const SizedBox(width: VoltiSpacing.s8),
        ]),
      );
}
