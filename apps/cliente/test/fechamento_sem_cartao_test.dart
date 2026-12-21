import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:volti_api/volti_api.dart';
import 'package:volti_cliente/core/backend.dart';
import 'package:volti_cliente/core/clock.dart';
import 'package:volti_cliente/core/router.dart';
import 'package:volti_cliente/core/services.dart';
import 'package:volti_cliente/core/session.dart';
import 'package:volti_cliente/features/summary/summary_screen.dart';

import 'galpao_fixtures.dart';
import 'helpers.dart';

/// Task 16 das lacunas (R2-01), revista em 2026-12-21: o app do cliente nao mostra valores nem
/// pagamento. Recibo pendente/processando vira so "Moto travada." (sem valor, caucao nem situacao do
/// pagamento), a pendencia da conta vira um aviso neutro na home e a reserva recusada com 409
/// `payment-pending` mostra o mesmo aviso neutro.

const _due = 21635;
const _deposit = 5000;
const _neutral = 'Há uma pendência na sua conta. Fale com o balcão da Volti.';

Receipt _receipt(ReceiptPaymentStatus status) => Receipt((b) => b
  ..rentalId = 'r1'
  ..number = 'VLT-20261024-R1'
  ..issuedAt = DateTime.utc(2026, 10, 24)
  ..vehicleCode = 'VLT-001'
  ..planCode = PlanCode.day
  ..coverage = InsuranceCoverage.basic
  ..startedAt = DateTime.utc(2026, 10, 24, 10)
  ..endedAt = DateTime.utc(2026, 10, 24, 13)
  ..durationSeconds = 10800
  ..paymentId = 'pay-r1'
  ..paymentStatus = status
  ..depositUsedCents = _deposit
  ..depositReleasedCents = 0
  ..amountDueCents = status == ReceiptPaymentStatus.pending ? _due : null
  ..paymentMethod = status == ReceiptPaymentStatus.paid ? PaymentMethod.pix : null
  ..pdfUrl = status == ReceiptPaymentStatus.paid ? 'https://files.volti.app/r1.pdf' : null
  ..breakdown = PriceBreakdown((p) => p
    ..lines.add(PriceLine((l) => l
      ..code = 'time'
      ..description = 'Tempo de uso (por dia)'
      ..amountCents = 26635))
    ..subtotalCents = 26635
    ..discountCents = 0
    ..insuranceCents = 0
    ..feesCents = 0
    ..totalCents = 26635).toBuilder());

class _DebtBackend extends GalpaoBackend {
  _DebtBackend({this.status = ReceiptPaymentStatus.pending});
  ReceiptPaymentStatus status;

  @override
  Future<Receipt> receipt(String rentalId) async => _receipt(status);
}

SessionState _delinquentSession() {
  final s = session();
  return SessionState(signedIn: true, customer: s.customer!.rebuild((b) => b.delinquent = true), consents: s.consents);
}

void _screen(WidgetTester t, {double scale = 1, Size size = const Size(412, 915)}) {
  t.view.physicalSize = size;
  t.view.devicePixelRatio = 1;
  t.platformDispatcher.textScaleFactorTestValue = scale;
  addTearDown(t.view.reset);
  addTearDown(t.platformDispatcher.clearTextScaleFactorTestValue);
}

Future<void> _settle(WidgetTester t) async {
  for (var i = 0; i < 6; i++) {
    await t.pump(const Duration(milliseconds: 300));
  }
}

Future<void> _summary(WidgetTester t, _DebtBackend b) async {
  await t.pumpWidget(testApp(const SummaryScreen(rentalId: 'r1'), overrides: [backendProvider.overrideWithValue(b)]));
  await t.pump();
  await t.pump(const Duration(seconds: 2));
}

Future<GoRouter> _app(WidgetTester t, _DebtBackend b, {String initial = '/home', Object? extra, bool delinquent = false}) async {
  final router = GoRouter(initialLocation: initial, initialExtra: extra, routes: appRoutes());
  addTearDown(router.dispose);
  await t.pumpWidget(testRouterApp(router, overrides: [
    backendProvider.overrideWithValue(b),
    pushServiceProvider.overrideWithValue(NoopPushService()),
    locationServiceProvider.overrideWithValue(FakeLocation()),
    sessionProvider.overrideWith(() => FakeSession(delinquent ? _delinquentSession() : session())),
    clockProvider.overrideWithValue(() => thu10),
  ]));
  await _settle(t);
  return router;
}

void main() {
  group('resumo sem valores (R2-01)', () {
    for (final status in [ReceiptPaymentStatus.pending, ReceiptPaymentStatus.processing, ReceiptPaymentStatus.paid]) {
      testWidgets('${status.name}: so "Moto travada.", sem valor, caucao, situacao do pagamento nem PDF', (t) async {
        _screen(t, size: const Size(412, 2000));
        await _summary(t, _DebtBackend(status: status));
        expect(find.text('Moto travada.'), findsOneWidget);
        expect(find.textContaining('R\$'), findsNothing);
        expect(find.textContaining('216,35'), findsNothing);
        expect(find.textContaining('Caução'), findsNothing);
        expect(find.textContaining('galpão'), findsNothing);
        expect(find.textContaining('agamento'), findsNothing);
        expect(find.byKey(const Key('receipt-status')), findsNothing);
        expect(find.byKey(const Key('receipt-invoice')), findsNothing);
        expect(find.byKey(const Key('receipt-counter-debt')), findsNothing);
        expect(find.byKey(const Key('receipt-pay-now')), findsNothing);
        await t.pumpWidget(const SizedBox());
      });
    }

    for (final scale in [1.0, 2.0]) {
      testWidgets('pendente a ${(scale * 100).round()}%: sem estouro', (t) async {
        _screen(t, scale: scale);
        await _summary(t, _DebtBackend());
        await t.pump(const Duration(seconds: 1));
        expect(t.takeException(), isNull);
        await t.pumpWidget(const SizedBox());
      });
    }
  });

  group('home e reserva (R2-01)', () {
    for (final scale in [1.0, 2.0]) {
      testWidgets('home a ${(scale * 100).round()}% com pendencia: aviso neutro, sem valor nem botao de pagar', (t) async {
        _screen(t, scale: scale, size: scale == 2 ? const Size(360, 740) : const Size(412, 915));
        await _app(t, _DebtBackend(), delinquent: true);
        expect(t.takeException(), isNull);
        expect(find.byKey(const Key('home-account-pending')), findsOneWidget);
        expect(find.text(_neutral), findsOneWidget);
        expect(find.textContaining('R\$'), findsNothing);
        expect(find.byKey(const Key('home-pay-now')), findsNothing);
        await t.pumpWidget(const SizedBox());
      });
    }

    testWidgets('sem pendencia a home nao mostra o aviso', (t) async {
      _screen(t);
      await _app(t, _DebtBackend());
      expect(find.byKey(const Key('home-account-pending')), findsNothing);
    });

    testWidgets('pre-reserva recusada com 409 payment-pending: aviso neutro e volta a home', (t) async {
      _screen(t);
      final b = _DebtBackend()..createError = conflict('payment-pending');
      final router = await _app(t, b, initial: '/pickup', extra: selection());
      await t.ensureVisible(find.text('Pré-reservar').last);
      await t.pump();
      await t.tap(find.text('Pré-reservar').last);
      await t.pump();
      await t.pump(const Duration(milliseconds: 300));
      expect(find.text(_neutral), findsOneWidget);
      expect(find.textContaining('R\$'), findsNothing);
      await _settle(t);
      expect(router.state.uri.path, '/home');
    });
  });
}
