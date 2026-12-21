// Validacao do ambiente de build release (API_BASE_URL, SUPPORT_PHONE e COGNITO_*; o app nao tem cartao, entao MP_PUBLIC_KEY nao e exigida).

import 'package:flutter_test/flutter_test.dart';
import 'package:volti_cliente/core/app_channel.dart';
import 'package:volti_cliente/core/cognito.dart';
import 'package:volti_cliente/core/release_env.dart';

const _cognito = CognitoConfig(region: 'sa-east-1', userPoolId: '', clientId: 'abc123', domain: 'volti.auth.sa-east-1.amazoncognito.com');

void main() {
  group('releaseEnvironmentProblems', () {
    test('fora de release nao exige nada', () {
      expect(releaseEnvironmentProblems(isRelease: false, apiBaseUrl: '', supportPhone: kSupportPhonePlaceholder, cognito: _cognito), isEmpty);
    });

    test('release completo e valido', () {
      expect(releaseEnvironmentProblems(isRelease: true, apiBaseUrl: 'https://api.volti.com.br', supportPhone: '+5511999990000', cognito: _cognito), isEmpty);
    });

    test('release sem API_BASE_URL', () {
      final p = releaseEnvironmentProblems(isRelease: true, apiBaseUrl: ' ', supportPhone: '+5511999990000', cognito: _cognito);
      expect(p, hasLength(1));
      expect(p.single, contains('API_BASE_URL'));
    });

    test('release sem SUPPORT_PHONE ou com o valor de exemplo', () {
      expect(releaseEnvironmentProblems(isRelease: true, apiBaseUrl: 'https://a', supportPhone: '', cognito: _cognito).single, contains('SUPPORT_PHONE'));
      expect(releaseEnvironmentProblems(isRelease: true, apiBaseUrl: 'https://a', supportPhone: kSupportPhonePlaceholder, cognito: _cognito).single, contains('exemplo'));
    });

    test('release sem MP_PUBLIC_KEY nao e problema (app sem pagamento, 2026-12-21)', () {
      expect(releaseEnvironmentProblems(isRelease: true, apiBaseUrl: 'https://a', supportPhone: '+5511999990000', cognito: _cognito), isEmpty);
    });

    test('release sem COGNITO_REGION, COGNITO_CLIENT_ID ou COGNITO_DOMAIN (login do cliente)', () {
      const none = CognitoConfig(region: '', userPoolId: '', clientId: ' ', domain: '');
      final p = releaseEnvironmentProblems(isRelease: true, apiBaseUrl: 'https://a', supportPhone: '+5511999990000', cognito: none);
      expect(p, hasLength(3));
      expect(p[0], contains('COGNITO_REGION'));
      expect(p[1], contains('COGNITO_CLIENT_ID'));
      expect(p[2], contains('COGNITO_DOMAIN'));
      const noDomain = CognitoConfig(region: 'sa-east-1', userPoolId: '', clientId: 'abc', domain: '');
      expect(releaseEnvironmentProblems(isRelease: true, apiBaseUrl: 'https://a', supportPhone: '+5511999990000', cognito: noDomain).single, contains('COGNITO_DOMAIN'));
      expect(releaseEnvironmentProblems(isRelease: false, apiBaseUrl: 'https://a', supportPhone: '+5511999990000', cognito: none), isEmpty);
    });

    test('release com tudo errado lista todos os problemas', () {
      const none = CognitoConfig(region: '', userPoolId: '', clientId: '');
      expect(releaseEnvironmentProblems(isRelease: true, apiBaseUrl: '', supportPhone: kSupportPhonePlaceholder, cognito: none), hasLength(5));
    });
  });

  test('SUPPORT_PHONE que nao parece telefone e recusado', () {
    for (final bad in ['abc', '12', '+55 (11) 9999']) {
      expect(releaseEnvironmentProblems(isRelease: true, apiBaseUrl: 'https://a', supportPhone: bad, cognito: _cognito).single, contains('invalido'), reason: bad);
    }
    expect(releaseEnvironmentProblems(isRelease: true, apiBaseUrl: 'https://a', supportPhone: '1133334444', cognito: _cognito), isEmpty);
  });

  group('canal do app', () {
    test('padrao e valor desconhecido = store (fail-safe)', () {
      expect(AppChannel.parse(null), AppChannel.store);
      expect(AppChannel.parse(''), AppChannel.store);
      expect(AppChannel.parse('store'), AppChannel.store);
      expect(AppChannel.parse('qualquer'), AppChannel.store);
      expect(AppChannel.parse('beta'), AppChannel.beta);
      expect(AppChannel.parse(' BETA '), AppChannel.beta);
      expect(kAppChannel, AppChannel.store, reason: 'sem --dart-define o canal e store');
    });

    test('release + beta aceita telefone de exemplo', () {
      expect(releaseEnvironmentProblems(isRelease: true, apiBaseUrl: 'https://a', supportPhone: kSupportPhonePlaceholder, cognito: _cognito, channel: AppChannel.beta), isEmpty);
    });

    test('release + beta continua exigindo telefone valido, API e Cognito', () {
      expect(releaseEnvironmentProblems(isRelease: true, apiBaseUrl: 'https://a', supportPhone: '', cognito: _cognito, channel: AppChannel.beta).single, contains('SUPPORT_PHONE'));
      expect(releaseEnvironmentProblems(isRelease: true, apiBaseUrl: 'https://a', supportPhone: 'abc', cognito: _cognito, channel: AppChannel.beta).single, contains('invalido'));
      expect(releaseEnvironmentProblems(isRelease: true, apiBaseUrl: '', supportPhone: kSupportPhonePlaceholder, cognito: _cognito, channel: AppChannel.beta).single, contains('API_BASE_URL'));
      const none = CognitoConfig(region: '', userPoolId: '', clientId: '');
      expect(releaseEnvironmentProblems(isRelease: true, apiBaseUrl: 'https://a', supportPhone: kSupportPhonePlaceholder, cognito: none, channel: AppChannel.beta), hasLength(3));
    });

    test('release + store continua recusando placeholder', () {
      final p = releaseEnvironmentProblems(isRelease: true, apiBaseUrl: 'https://a', supportPhone: kSupportPhonePlaceholder, cognito: _cognito, channel: AppChannel.store);
      expect(p, hasLength(1));
    });

    test('SOS: so o placeholder no beta fica indisponivel', () {
      expect(isSupportPhoneUnavailable(channel: AppChannel.beta, phone: kSupportPhonePlaceholder), isTrue);
      expect(isSupportPhoneUnavailable(channel: AppChannel.beta, phone: '+5511999990000'), isFalse);
      expect(isSupportPhoneUnavailable(channel: AppChannel.store, phone: kSupportPhonePlaceholder), isFalse);
    });
  });
}
