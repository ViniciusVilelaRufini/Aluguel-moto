import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:volti_flutter/volti_flutter.dart';

import '../../core/widgets.dart';

enum RideMoreAction { swapBattery, reportProblem, shareTrip }

/// Folha "Mais opcoes" da corrida: o que o cliente usa de vez em quando. Devolve a acao tocada; quem abriu executa.
class RideMoreSheet extends StatelessWidget {
  const RideMoreSheet({super.key});

  static Future<RideMoreAction?> show(BuildContext context) =>
      VoltiBottomSheet.show<RideMoreAction>(context, builder: (_) => const RideMoreSheet());

  @override
  Widget build(BuildContext context) {
    final l = context.l;
    final rows = [
      (RideMoreAction.swapBattery, LucideIcons.batteryCharging, l.swapBattery),
      (RideMoreAction.reportProblem, LucideIcons.circleAlert, l.reportProblem),
      (RideMoreAction.shareTrip, LucideIcons.share2, l.shareTrip),
    ];
    return SingleChildScrollView(
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Semantics(header: true, child: Text(l.moreOptions, style: VoltiTypography.title)),
        const SizedBox(height: VoltiSpacing.s8),
        for (final (action, icon, label) in rows)
          ListRow(title: label, icon: icon, trailing: ListRowTrailing.chevron, onTap: () => Navigator.of(context).pop(action)),
      ]),
    );
  }
}
