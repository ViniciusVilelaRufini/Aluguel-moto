import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:volti_api/volti_api.dart';
import 'package:volti_cliente/core/backend.dart';
import 'package:volti_cliente/core/errors.dart';
import 'package:volti_cliente/features/account/account_screens.dart';

import 'helpers.dart';

/// Task 30 (varredura E2E na AWS dev): exclusao de conta bloqueada (item 36). A tela de cartoes saiu
/// do app (app sem pagamento, 2026-12-21).


void main() {
  group('Exclusão de conta bloqueada (item 36)', () {
    testWidgets('409 account-deletion-blocked abre um diálogo com o que fazer (texto da API)', (t) async {
      final backend = _DeleteBackend();
      await t.pumpWidget(testApp(
        Consumer(builder: (context, ref, _) => Scaffold(body: TextButton(onPressed: () => confirmDeleteAccount(context, ref), child: const Text('excluir')))),
        overrides: [backendProvider.overrideWithValue(backend)],
      ));
      await t.tap(find.text('excluir'));
      await t.pumpAndSettle();
      await t.tap(find.text('Excluir conta').last);
      await t.pumpAndSettle();
      expect(backend.calls, 1);
      expect(find.text('Não dá para excluir a conta agora'), findsOneWidget);
      expect(find.byKey(const Key('delete-account-blocked')), findsOneWidget);
      expect(find.text('Você tem uma reserva de moto em aberto. Cancele a reserva no app antes de excluir a conta.'), findsOneWidget);
    });
  });
}

class _DeleteBackend extends FakeBackend {
  int calls = 0;
  @override
  Future<AccountDeletion> deleteAccount() async {
    calls++;
    throw AppFailure(
      kind: FailureKind.api,
      status: 409,
      slug: 'account-deletion-blocked',
      detail: 'Você tem uma reserva de moto em aberto. Cancele a reserva no app antes de excluir a conta.',
    );
  }
}
