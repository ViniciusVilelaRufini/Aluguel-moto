import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:volti_api/volti_api.dart';
import 'package:volti_cliente/core/backend.dart';
import 'package:volti_cliente/core/errors.dart';
import 'package:volti_cliente/core/services.dart';
import 'package:volti_cliente/core/session.dart';
import 'package:volti_cliente/features/account/account_screens.dart';
import 'package:volti_flutter/volti_flutter.dart';

import 'helpers.dart';

PresignedUpload _target(String key) => PresignedUpload((b) => b
  ..objectKey = key
  ..uploadUrl = 'https://s3.local/$key'
  ..method = PresignedUploadMethodEnum.PUT
  ..expiresAt = DateTime.utc(2026, 10, 21, 12));

/// Backend unico para a conta: grava o que as telas chamam.
class AccountBackend extends FakeBackend {
  // sinistro
  final sentClaims = <(String, ClaimType, String, List<String>)>[];
  int uploadsRequested = 0;
  bool failNextUpload = false;
  final uploadedBytes = <Uint8List>[];
  // contato
  final profileUpdates = <(String?, String?)>[];

  @override
  Future<PresignedUpload> supportUpload(UploadContentType contentType) async {
    uploadsRequested++;
    return _target('support/c1/anexo-$uploadsRequested.jpg');
  }

  @override
  Future<void> upload(PresignedUpload target, Uint8List bytes, String contentType) async {
    if (failNextUpload) {
      failNextUpload = false;
      throw AppFailure(kind: FailureKind.network);
    }
    uploadedBytes.add(bytes);
  }

  @override
  Future<Claim> claim(String rentalId, ClaimType type, String description, {List<String> photoKeys = const []}) async {
    sentClaims.add((rentalId, type, description, photoKeys));
    return Claim((b) => b
      ..id = 'cl1'
      ..customerId = 'c1'
      ..rentalId = rentalId
      ..type = type
      ..status = ClaimStatus.submitted
      ..description = description
      ..occurredAt = DateTime.utc(2026, 10, 21)
      ..createdAt = DateTime.utc(2026, 10, 21)
      ..updatedAt = DateTime.utc(2026, 10, 21));
  }

  @override
  Future<List<Rental>> rentals() async => [sampleRental(status: RentalStatus.ended)];

  @override
  Future<void> updateProfile({String? name, String? phone, String? emergencyName, String? emergencyPhone}) async {
    profileUpdates.add((emergencyName, emergencyPhone));
  }
}

class _CountingPicker implements PhotoPicker {
  int n = 0;
  @override
  Future<Uint8List?> take({bool front = false}) async => Uint8List.fromList([++n, 2, 3]);
}

class _RefreshingSession extends FakeSession {
  _RefreshingSession(super.initial);
  int refreshes = 0;
  @override
  Future<void> refresh() async => refreshes++;
}


void main() {
  group('F5/F4 sinistro', () {
    Future<AccountBackend> pumpClaim(WidgetTester t) async {
      tallScreen(t);
      final backend = AccountBackend();
      await t.pumpWidget(testApp(const ClaimScreen(rentalId: 'r1'), overrides: [
        backendProvider.overrideWithValue(backend),
        photoPickerProvider.overrideWithValue(_CountingPicker()),
      ]));
      await t.pumpAndSettle();
      return backend;
    }

    VoltiButton sendButton(WidgetTester t) =>
        t.widget<VoltiButton>(find.widgetWithText(VoltiButton, 'Enviar sinistro'));

    testWidgets('descricao com 9 caracteres nao envia; 10 libera (minLength do contrato)', (t) async {
      final backend = await pumpClaim(t);
      expect(sendButton(t).onPressed, isNull);
      await t.enterText(find.byKey(const Key('claim-description')), '123456789');
      await t.pump();
      expect(sendButton(t).onPressed, isNull);
      expect(find.text('Falta 1 caractere (mínimo de 10)'), findsOneWidget);
      // Espacos nas pontas nao contam (a API recebe o texto aparado).
      await t.enterText(find.byKey(const Key('claim-description')), '  123456789  ');
      await t.pump();
      expect(sendButton(t).onPressed, isNull);
      await t.enterText(find.byKey(const Key('claim-description')), '1234567890');
      await t.pump();
      expect(sendButton(t).onPressed, isNotNull);
      expect(find.textContaining('mínimo de 10'), findsNothing);
      await t.tap(find.text('Enviar sinistro'));
      await t.pumpAndSettle();
      expect(backend.sentClaims.single.$3, '1234567890');
      expect(backend.sentClaims.single.$4, isEmpty);
    });

    testWidgets('fotos e boletim de ocorrencia sobem pelo /support/uploads e vao no photoObjectKeys', (t) async {
      final backend = await pumpClaim(t);
      await t.tap(find.text('Furto'));
      await t.tap(find.byKey(const Key('claim-add-photo')));
      await t.pumpAndSettle();
      await t.tap(find.byKey(const Key('claim-add-photo')));
      await t.pumpAndSettle();
      await t.tap(find.byKey(const Key('claim-add-report')));
      await t.pumpAndSettle();
      expect(backend.uploadsRequested, 3);
      expect(backend.uploadedBytes.length, 3);
      expect(find.byKey(const Key('claim-thumb-0')), findsNWidgets(2)); // 1a foto e 1a pagina do BO
      expect(find.byKey(const Key('claim-thumb-1')), findsOneWidget);
      expect(find.text('Em furto ou acidente, o boletim de ocorrência agiliza a análise. Fotografe as páginas.'), findsOneWidget);

      await t.enterText(find.byKey(const Key('claim-description')), 'Levaram a moto na frente da padaria.');
      await t.pump();
      await t.tap(find.text('Enviar sinistro'));
      await t.pumpAndSettle();
      final c = backend.sentClaims.single;
      expect(c.$2, ClaimType.theft);
      expect(c.$4, ['support/c1/anexo-1.jpg', 'support/c1/anexo-2.jpg', 'support/c1/anexo-3.jpg']);
    });

    testWidgets('anexo que falhou bloqueia o envio ate tentar de novo ou remover', (t) async {
      final backend = await pumpClaim(t);
      backend.failNextUpload = true;
      await t.tap(find.byKey(const Key('claim-add-photo')));
      await t.pumpAndSettle();
      expect(find.text('Tentar'), findsOneWidget);
      await t.enterText(find.byKey(const Key('claim-description')), 'Bati numa guia e o pneu furou.');
      await t.pump();
      await t.tap(find.text('Enviar sinistro'));
      await t.pumpAndSettle();
      expect(backend.sentClaims, isEmpty);
      await t.tap(find.text('Tentar'));
      await t.pumpAndSettle();
      expect(find.text('Tentar'), findsNothing);
      await t.tap(find.text('Enviar sinistro'));
      await t.pumpAndSettle();
      expect(backend.sentClaims.single.$4, ['support/c1/anexo-2.jpg']);
    });

    testWidgets('remover anexo tira a chave do envio', (t) async {
      final backend = await pumpClaim(t);
      await t.tap(find.byKey(const Key('claim-add-photo')));
      await t.pumpAndSettle();
      await t.tap(find.byTooltip('Remover anexo 1'));
      await t.pumpAndSettle();
      expect(find.byKey(const Key('claim-thumb-0')), findsNothing);
      await t.enterText(find.byKey(const Key('claim-description')), 'Arranhão no paralama traseiro.');
      await t.pump();
      await t.tap(find.text('Enviar sinistro'));
      await t.pumpAndSettle();
      expect(backend.sentClaims.single.$4, isEmpty);
    });
  });

  group('C11 contato de emergencia', () {
    testWidgets('valida o celular, grava em E.164 e recarrega a sessao', (t) async {
      tallScreen(t);
      final backend = AccountBackend();
      final s = _RefreshingSession(session());
      await t.pumpWidget(testApp(const EmergencyContactScreen(), overrides: [
        backendProvider.overrideWithValue(backend),
        sessionProvider.overrideWith(() => s),
      ]));
      await t.pumpAndSettle();
      // Sem a autorizacao do contato, Salvar fica desabilitado.
      expect(t.widget<VoltiButton>(find.widgetWithText(VoltiButton, 'Salvar')).onPressed, isNull);
      expect(find.text('Tenho autorização desta pessoa para receber minha localização em emergências'), findsOneWidget);
      await t.tap(find.byKey(const Key('emergency-consent')));
      await t.pump();
      expect(t.widget<VoltiButton>(find.widgetWithText(VoltiButton, 'Salvar')).onPressed, isNotNull);
      await t.tap(find.text('Salvar'));
      await t.pump();
      expect(find.text('Informe o nome do contato'), findsOneWidget);
      expect(find.text('Celular inválido. Use DDD + número.'), findsOneWidget);
      expect(backend.profileUpdates, isEmpty);

      await t.enterText(find.byKey(const Key('emergency-name')), 'Maria Lima');
      await t.enterText(find.byKey(const Key('emergency-phone')), '98765-4321');
      await t.tap(find.text('Salvar'));
      await t.pump();
      expect(find.text('Celular inválido. Use DDD + número.'), findsOneWidget);
      expect(backend.profileUpdates, isEmpty);

      await t.enterText(find.byKey(const Key('emergency-phone')), '(11) 98765-4321');
      await t.tap(find.text('Salvar'));
      await t.pumpAndSettle();
      expect(backend.profileUpdates.single, ('Maria Lima', '+5511987654321'));
      expect(s.refreshes, 1);
      expect(find.text('Contato de emergência salvo'), findsOneWidget);
      await t.pump(const Duration(seconds: 5));
      await t.pumpAndSettle();
    });

    testWidgets('preenche com o contato ja salvo', (t) async {
      final c = customer().rebuild((b) => b
        ..emergencyContactName = 'João'
        ..emergencyContactPhone = '+5521912345678');
      await t.pumpWidget(testApp(const EmergencyContactScreen(), overrides: [
        backendProvider.overrideWithValue(AccountBackend()),
        sessionProvider.overrideWith(() => FakeSession(SessionState(signedIn: true, customer: c))),
      ]));
      await t.pumpAndSettle();
      expect(find.text('João'), findsOneWidget);
      expect(find.text('(21) 91234-5678'), findsOneWidget);
    });

    test('toE164', () {
      expect(toE164('(11) 98765-4321'), '+5511987654321');
      expect(toE164('11 3456-7890'), '+551134567890');
      expect(toE164('5511987654321'), '+5511987654321');
      expect(toE164('+351 912 345 678'), '+351912345678');
      expect(toE164('98765-4321'), isNull);
      expect(toE164('+0123'), isNull);
      expect(formatPhoneBr('+5511987654321'), '(11) 98765-4321');
    });
  });

  group('A1-A15 conta', () {
    testWidgets('perfil com selos e grupos do design; sem carteira, plano, cartoes nem contestacao', (t) async {
      tallScreen(t);
      final backend = AccountBackend();
      await t.pumpWidget(testApp(const AccountScreen(), overrides: [
        backendProvider.overrideWithValue(backend),
        sessionProvider.overrideWith(() => FakeSession(session())),
      ]));
      await t.pumpAndSettle();
      expect(find.text('Minha conta'), findsOneWidget);
      expect(find.text('AL'), findsOneWidget);
      expect(find.text('Verificada'), findsOneWidget);
      expect(find.text('18+'), findsOneWidget);
      // App sem valores (2026-12-21): nada de carteira, plano, cartoes ou contestacao de cobranca.
      expect(find.byType(StatTile), findsNothing);
      expect(find.text('Carteira'), findsNothing);
      expect(find.textContaining('R\$'), findsNothing);
      expect(find.text('Cartões'), findsNothing);
      expect(find.text('PLANO'), findsNothing);
      for (final g in ['VIAGENS', 'AJUDA', 'PRIVACIDADE (LGPD)']) {
        expect(find.text(g), findsOneWidget, reason: g);
      }
      expect(find.text('Histórico de corridas'), findsOneWidget);
      expect(find.text('1'), findsOneWidget); // contagem do historico
      expect(find.text('Sinistros'), findsOneWidget);
      expect(find.textContaining('Contestar'), findsNothing);
      expect(find.text('Chat com o suporte'), findsOneWidget);
      expect(find.text('Central de ajuda'), findsOneWidget);
      expect(find.text('Regras de trânsito para autopropelidos'), findsOneWidget);
      expect(find.text('Contato de emergência'), findsOneWidget);
      expect(find.text('Baixar meus dados'), findsOneWidget);
      expect(find.text('Excluir conta'), findsOneWidget);
      // Dependem de contrato (docs/decisoes.md): fora da UI.
      expect(find.textContaining('Cupons'), findsNothing);
      expect(find.textContaining('Estações'), findsNothing);
      expect(find.textContaining('manutenção'), findsNothing);
      expect(t.takeException(), isNull);
    });

    testWidgets('a 200% de fonte nao estoura', (t) async {
      t.view.physicalSize = const Size(390, 3000);
      t.view.devicePixelRatio = 1;
      addTearDown(t.view.reset);
      await t.pumpWidget(MediaQuery(
        data: const MediaQueryData(textScaler: TextScaler.linear(2)),
        child: testApp(const AccountScreen(), overrides: [
          backendProvider.overrideWithValue(AccountBackend()),
          sessionProvider.overrideWith(() => FakeSession(session())),
        ]),
      ));
      await t.pumpAndSettle();
      expect(t.takeException(), isNull);
    });

    testWidgets('regras de transito abrem direto', (t) async {
      await t.pumpWidget(testApp(const TrafficRulesScreen()));
      await t.pumpAndSettle();
      expect(find.text('Regras de trânsito'), findsOneWidget);
      expect(find.text('Velocidade máxima'), findsOneWidget);
    });

  });

}
