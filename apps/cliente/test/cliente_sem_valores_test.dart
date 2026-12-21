import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:volti_api/volti_api.dart';
import 'package:volti_cliente/core/backend.dart';
import 'package:volti_cliente/core/clock.dart';
import 'package:volti_cliente/core/errors.dart';
import 'package:volti_cliente/core/push_routing.dart';
import 'package:volti_cliente/core/services.dart';
import 'package:volti_cliente/core/session.dart';
import 'package:volti_cliente/features/account/account_screens.dart';
import 'package:volti_cliente/features/ride/ride_data.dart';
import 'package:volti_cliente/features/ride/ride_screen.dart';
import 'package:volti_cliente/features/summary/summary_screen.dart';
import 'package:volti_cliente/l10n/app_localizations_pt.dart';

import 'galpao_fixtures.dart' show plan;
import 'helpers.dart';

/// App do cliente sem valores nem pagamento (decisao de 2026-12-21): o pagamento e no balcao.
/// Nenhuma tela mostra R$, tarifa, "sem custo", periodo pre-pago ou cronometro do aluguel, e as
/// recusas da API por motivo financeiro viram um aviso neutro.

final _until = DateTime.utc(2026, 11, 5, 15, 30);

/// Cronometro do aluguel ("452:51:09", "12:05:33") ou contagem "mm:ss".
final _timer = RegExp(r'\d+:\d\d:\d\d');

Receipt _receipt({ReceiptPaymentStatus status = ReceiptPaymentStatus.pending}) => Receipt((b) => b
  ..rentalId = 'r1'
  ..number = 'VLT-20261105-R1'
  ..issuedAt = DateTime.utc(2026, 11, 5, 18)
  ..vehicleCode = 'VLT-001'
  ..planCode = PlanCode.monthly
  ..coverage = InsuranceCoverage.full
  ..startedAt = DateTime.utc(2026, 11, 4, 15, 30)
  ..endedAt = DateTime.utc(2026, 11, 5, 18)
  ..durationSeconds = 95400
  ..paymentId = 'pay-1'
  ..paymentStatus = status
  ..amountDueCents = status == ReceiptPaymentStatus.pending ? 6000 : null
  ..depositUsedCents = 2000
  ..breakdown = PriceBreakdown((p) => p
    ..lines.addAll([
      PriceLine((l) => l
        ..code = 'counter_plan'
        ..description = 'Plano mensal (balcão)'
        ..amountCents = 80500),
      PriceLine((l) => l
        ..code = 'counter_prepaid'
        ..description = 'Pago no balcão'
        ..amountCents = -80500),
    ])
    ..subtotalCents = 80500
    ..discountCents = 0
    ..insuranceCents = 0
    ..feesCents = 0
    ..totalCents = 6000).toBuilder());

/// Aluguel mensal do balcao com seguro completo, ja pago no balcao e com periodo pre-pago.
Rental _counterRental({RentalStatus status = RentalStatus.active, int costCents = 0}) => sampleRental(status: status).rebuild((b) => b
  ..planCode = PlanCode.monthly
  ..coverage = InsuranceCoverage.full
  ..startedAt = DateTime.utc(2026, 10, 15, 19, 5)
  ..elapsedSeconds = 452 * 3600 + 51 * 60 + 9
  ..costCents = costCents
  ..prepaidUntil = _until
  ..breakdown = PriceBreakdown((p) => p
    ..lines.addAll([
      PriceLine((l) => l
        ..code = 'counter_prepaid'
        ..description = 'Pago no balcão'
        ..amountCents = -80500),
    ])
    ..subtotalCents = 0
    ..discountCents = 0
    ..insuranceCents = 0
    ..feesCents = 0
    ..totalCents = costCents).toBuilder());

class SemValoresBackend extends FakeBackend {
  Rental rentalValue = _counterRental();
  Receipt receiptValue = _receipt();

  @override
  Future<List<PricingPlan>> plans() async => [plan(PlanCode.monthly, 'Mensal', PlanUnit.month, 80500)];
  @override
  Future<List<Rental>> rentals() async => [sampleRental(status: RentalStatus.ended).rebuild((b) => b..costCents = 80500)];
  @override
  Future<Receipt> receipt(String rentalId) async => receiptValue;
  @override
  Future<Rental?> currentRental() async => rentalValue;
  @override
  Future<Rental> rental(String id) async => rentalValue;
  @override
  Future<Vehicle> vehicleByCode(String code) async => sampleVehicle();
  @override
  Future<List<GeoZone>> zones() async => const [];
  @override
  Future<Me> me() async => Me((b) => b
    ..id = 'c1'
    ..pool = AuthPool.customer
    ..email = 'a@b.c'
    ..customer = customer().toBuilder());
}

late SemValoresBackend backend;

Future<void> _pump(WidgetTester t, Widget child, {DateTime? now}) async {
  tallScreen(t);
  await t.pumpWidget(testApp(child, overrides: [
    backendProvider.overrideWithValue(backend),
    sessionProvider.overrideWith(() => FakeSession(session())),
    realtimeFactoryProvider.overrideWithValue(FakeRealtime.new),
    locationServiceProvider.overrideWithValue(FakeLocation()),
    rentalTrackProvider.overrideWith((ref, id) async => const []),
    if (now != null) clockProvider.overrideWithValue(() => now),
  ]));
  await t.pump();
  await t.pump(const Duration(milliseconds: 50));
  await t.pump(const Duration(milliseconds: 50));
}

/// Todo o texto desenhado na tela.
String _allText(WidgetTester t) => t.widgetList<RichText>(find.byType(RichText)).map((w) => w.text.toPlainText()).join('\n');

void _expectNoMoney(WidgetTester t) {
  final text = _allText(t);
  expect(text, isNot(contains('R\$')));
  expect(text.toLowerCase(), isNot(contains('tarifa')));
  expect(text.toLowerCase(), isNot(contains('sem custo')));
  expect(text.toLowerCase(), isNot(contains('caução')));
  expect(text.toLowerCase(), isNot(contains('pago no balcão')));
  expect(text.toLowerCase(), isNot(contains('acertar')));
  expect(text.toLowerCase(), isNot(contains('custo')));
}

void _expectNoRentalTime(WidgetTester t) {
  final text = _allText(t);
  expect(_timer.hasMatch(text), isFalse, reason: 'sem cronometro do aluguel: $text');
  expect(text, isNot(contains('Período até')));
  expect(text.toLowerCase(), isNot(contains('seu período')));
  expect(find.byKey(const Key('ride-clock')), findsNothing);
}

void main() {
  setUp(() => backend = SemValoresBackend());

  group('corrida', () {
    testWidgets('pausada: sem R\$, sem "Tarifa", sem "sem custo", sem cronometro nem "Período até"', (t) async {
      backend.rentalValue = _counterRental(status: RentalStatus.paused);
      await _pump(t, const RideScreen(), now: _until.subtract(const Duration(days: 3)));
      // Continua: estado, plano, seguro, bateria e os botoes.
      expect(find.text('Corrida pausada · Mensal · Seguro completo'), findsOneWidget);
      expect(find.text('Pausada'), findsOneWidget);
      expect(find.text('Bateria'), findsOneWidget);
      expect(find.byKey(const Key('ride-pause')), findsOneWidget);
      _expectNoMoney(t);
      _expectNoRentalTime(t);
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('em corrida, na ultima hora e depois do fim do periodo: nada de valor nem de prazo', (t) async {
      for (final now in [_until.subtract(const Duration(minutes: 30)), _until.add(const Duration(hours: 2))]) {
        backend.rentalValue = _counterRental(costCents: 6000);
        await _pump(t, const RideScreen(), now: now);
        expect(find.text('Em corrida · Mensal · Seguro completo'), findsOneWidget);
        _expectNoMoney(t);
        _expectNoRentalTime(t);
        await t.pump(const Duration(seconds: 2));
        _expectNoRentalTime(t);
        await t.pumpWidget(const SizedBox());
      }
    });

    test('push do fim do periodo so abre a corrida; com o app aberto nao vira aviso', () {
      expect(routeForPush(const {'type': 'rental.prepaid_ending', 'rentalId': 'r1'}), '/ride');
      expect(
        pushForegroundText(const PushPayload(
          title: 'Fim do período',
          body: 'Seu período termina às 12:30. O excedente é acertado no galpão.',
          data: {'type': 'rental.prepaid_ending', 'rentalId': 'r1'},
        )),
        isNull,
      );
    });

    test('push com dinheiro ou de pagamento nao vira aviso; os outros continuam', () {
      expect(pushForegroundText(const PushPayload(title: 'Recibo', body: 'Total R\$ 12,00', data: {'type': 'rental.finished'})), isNull);
      expect(pushForegroundText(const PushPayload(title: 'Pagamento', body: 'Aprovado', data: {'type': 'payment.updated'})), isNull);
      expect(pushForegroundText(const PushPayload(title: 'Sua moto está pronta', body: 'Retire no balcão', data: {'type': 'handover.pending'})),
          'Sua moto está pronta: Retire no balcão');
      expect(pushForegroundText(const PushPayload()), isNull);
    });
  });

  group('resumo e historico', () {
    testWidgets('resumo da corrida: trajeto e avaliacao, sem valores, recibo, duracao nem contestacao', (t) async {
      await _pump(t, const SummaryScreen(rentalId: 'r1'));
      await t.pump(const Duration(seconds: 2));
      expect(find.text('Resumo da corrida'), findsOneWidget);
      expect(find.text('Moto travada.'), findsOneWidget);
      expect(find.byKey(const Key('summary-finish')), findsOneWidget);
      expect(find.byKey(const Key('receipt-invoice')), findsNothing);
      expect(find.byKey(const Key('receipt-counter-debt')), findsNothing);
      expect(find.textContaining('Contestar'), findsNothing);
      expect(find.textContaining('Recibo'), findsNothing);
      expect(find.textContaining('Pix'), findsNothing);
      expect(find.textContaining('26 h'), findsNothing); // duracao (95400 s)
      _expectNoMoney(t);
      await t.pumpWidget(const SizedBox());
    });

    testWidgets('historico sem valor nem duracao, e sem contestar cobranca', (t) async {
      await _pump(t, const HistoryScreen());
      await t.pumpAndSettle();
      expect(find.text('Histórico de corridas'), findsOneWidget);
      expect(find.text('VLT-001'), findsOneWidget);
      _expectNoMoney(t);
      expect(find.textContaining('min'), findsNothing);
      await t.tap(find.text('VLT-001'));
      await t.pumpAndSettle();
      expect(find.text('Ver resumo'), findsOneWidget);
      expect(find.text('Abrir sinistro'), findsOneWidget);
      expect(find.textContaining('Contestar'), findsNothing);
      _expectNoMoney(t);
    });

    testWidgets('conta sem carteira, plano, cartoes nem contestacao', (t) async {
      await _pump(t, const AccountScreen());
      await t.pumpAndSettle();
      expect(find.text('Carteira'), findsNothing);
      expect(find.text('Cartões'), findsNothing);
      expect(find.text('PLANO'), findsNothing);
      expect(find.text('Sinistros'), findsOneWidget);
      _expectNoMoney(t);
    });
  });

  group('recusas por motivo financeiro', () {
    final l = AppLocalizationsPt();
    const neutral = 'Há uma pendência na sua conta. Fale com o balcão da Volti.';

    test('viram o aviso neutro, sem valor nem acao de pagamento', () {
      for (final (status, slug) in [
        (403, 'customer-delinquent'),
        (409, 'payment-pending'),
        (402, 'payment-declined'),
        (409, 'debt-in-collection'),
        (409, 'deposit-in-use'),
        (422, 'card-required'),
        (422, 'subscription-required'),
      ]) {
        final f = AppFailure(kind: FailureKind.api, status: status, slug: slug, detail: 'Pague R\$ 60,00 no Pix');
        expect(f.isAccountPending, isTrue, reason: slug);
        expect(f.message(l), neutral, reason: slug);
      }
      expect(l.accountPendingNotice, neutral);
      expect(l.blockDelinquent, neutral);
    });

    test('texto da API com valor tambem vira o aviso neutro; os outros erros seguem iguais', () {
      expect(AppFailure(kind: FailureKind.api, status: 409, slug: 'x', detail: 'Saldo de R\$ 12,00 em aberto').message(l), neutral);
      final other = AppFailure(kind: FailureKind.api, status: 409, slug: 'vehicle-unavailable', detail: 'A moto acabou de ser reservada.');
      expect(other.isAccountPending, isFalse);
      expect(other.message(l), 'A moto acabou de ser reservada.');
    });
  });
}
