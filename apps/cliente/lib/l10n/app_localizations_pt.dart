// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Portuguese (`pt`).
class AppLocalizationsPt extends AppLocalizations {
  AppLocalizationsPt([String locale = 'pt']) : super(locale);

  @override
  String get acceptLocation =>
      'Permito o uso da minha localização durante o aluguel';

  @override
  String get acceptLocationHint =>
      'Só rastreamos sua posição com um aluguel ativo. Você pode revogar quando quiser em Conta.';

  @override
  String get acceptLocationHintHere =>
      'Só rastreamos sua posição com um aluguel ativo. Você pode desligar aqui quando quiser.';

  @override
  String get privacyConsents => 'Consentimentos';

  @override
  String get privacyDocuments => 'Documentos';

  @override
  String get acceptMarketing => 'Quero receber novidades e ofertas';

  @override
  String get acceptTerms =>
      'Aceito os termos de uso e a política de privacidade';

  @override
  String get account => 'Conta';

  @override
  String get accountNoName => 'Sua conta';

  @override
  String get accountTitle => 'Minha conta';

  @override
  String get accountPendingNotice =>
      'Há uma pendência na sua conta. Fale com o balcão da Volti.';

  @override
  String get adultOnly => 'É preciso ter 18 anos ou mais';

  @override
  String get allowAndContinue => 'Permitir e continuar';

  @override
  String get back => 'Voltar';

  @override
  String get backToRide => 'Voltar à corrida';

  @override
  String get badgeAdult => '18+';

  @override
  String get badgeNoLicense => 'Sem CNH';

  @override
  String get badgeNoPlate => 'Sem placa';

  @override
  String get battery => 'Bateria';

  @override
  String get birthDate => 'Data de nascimento';

  @override
  String get callSupport => 'Ligar para o suporte';

  @override
  String get callSupportUnavailableBeta =>
      'Suporte indisponível na versão de teste';

  @override
  String get betaBadge => 'Versão de teste';

  @override
  String get callSamu => 'Ligar 192 (SAMU)';

  @override
  String get callSamuSemantics => 'Ligar para o SAMU, telefone 192';

  @override
  String get callPolice => 'Ligar 190 (Polícia)';

  @override
  String get callPoliceSemantics => 'Ligar para a Polícia, telefone 190';

  @override
  String get cancel => 'Cancelar';

  @override
  String get checkReturnText =>
      'Estacione numa área verde do mapa antes de encerrar.';

  @override
  String get claimAccident => 'Acidente';

  @override
  String get claimDamage => 'Dano à moto';

  @override
  String get claimDescription => 'Conte o que aconteceu';

  @override
  String get claimInjury => 'Lesão pessoal';

  @override
  String get claimSent => 'Sinistro enviado. Vamos entrar em contato.';

  @override
  String get claimTheft => 'Furto';

  @override
  String get close => 'Fechar';

  @override
  String get consentLocationTitle => 'Localização durante o aluguel';

  @override
  String get continueLabel => 'Continuar';

  @override
  String get continueWithEmail => 'Entrar com e-mail';

  @override
  String get coverage => 'Seguro';

  @override
  String get cpf => 'CPF';

  @override
  String get dataSubtitle => 'Não pedimos CNH. Só confirmamos que é você.';

  @override
  String get dataTitle => 'Seus dados';

  @override
  String get deleteAccount => 'Excluir minha conta';

  @override
  String get deleteAccountConfirm => 'Excluir conta';

  @override
  String get deleteAccountText =>
      'Seus dados pessoais serão apagados. O histórico de aluguéis pode ser mantido pelo prazo legal.';

  @override
  String get deleteAccountTitle => 'Excluir conta?';

  @override
  String get pickupWhenLine => 'Retirada';

  @override
  String pickupWhenValue(String weekday, String date, String time) {
    return '$weekday $date às $time';
  }

  @override
  String get documentPhoto => 'Foto do documento (RG ou CNH)';

  @override
  String get documentPhotoCnh => 'Foto da CNH';

  @override
  String get documentPhotoRg => 'Foto do RG';

  @override
  String get photoSent => 'Enviada';

  @override
  String get photoRetake => 'Refazer';

  @override
  String get documentPhotoHint => 'Frente, sem reflexo';

  @override
  String get email => 'E-mail';

  @override
  String get endRideText => 'A moto será travada e a corrida, encerrada.';

  @override
  String get endRideTitle => 'Encerrar corrida?';

  @override
  String get errorGeneric => 'Algo deu errado. Tente de novo.';

  @override
  String get errorNetwork =>
      'Sem conexão com a internet. Confira sua rede e tente de novo.';

  @override
  String get errorUnauthorized => 'Sua sessão expirou. Entre de novo.';

  @override
  String get exportData => 'Exportar meus dados';

  @override
  String get fullName => 'Nome completo';

  @override
  String get fullNameHint => 'Como no documento';

  @override
  String get goToMap => 'Ir para o mapa';

  @override
  String get helpCenter => 'Central de ajuda';

  @override
  String get helpIntro =>
      'Sua moto é um equipamento autopropelido: até 32 km/h, sem placa e sem CNH. Veja as regras para andar com segurança.';

  @override
  String get helpRule1Title => 'Onde posso andar';

  @override
  String get helpRule1Text =>
      'Ciclovias, ciclofaixas e vias de baixa velocidade. Em calçadas e áreas de pedestres, respeite 6 km/h.';

  @override
  String get helpRule2Title => 'Velocidade máxima';

  @override
  String get helpRule2Text =>
      'Nunca passe de 32 km/h. Em ciclovias, respeite 20 km/h.';

  @override
  String get helpRule3Title => 'Capacete e equipamentos';

  @override
  String get helpRule3Text =>
      'Use capacete, respeite semáforos e sinalização e não ande em duas pessoas.';

  @override
  String get helpRule4Title => 'Onde estacionar';

  @override
  String get helpRule4Text =>
      'Só encerre a corrida em pontos de devolução (áreas verdes no mapa), sem atrapalhar a calçada.';

  @override
  String get helpRule5Title => 'Em caso de queda ou emergência';

  @override
  String get helpRule5Text =>
      'Toque em SOS na tela da corrida para ligar para o suporte ou compartilhar sua localização com um contato.';

  @override
  String get history => 'Histórico';

  @override
  String get historyEmpty => 'Você ainda não fez nenhuma corrida.';

  @override
  String get imFine => 'Estou bem';

  @override
  String get insurance => 'Seguro';

  @override
  String get kycApprovedText =>
      'Sua identidade foi confirmada. Já dá para andar.';

  @override
  String get kycApprovedTitle => 'Tudo certo';

  @override
  String get kycHomeNotice =>
      'Você pode reservar depois da aprovação. Toque para ver o status.';

  @override
  String get kycPendingShort => 'Em análise';

  @override
  String get kycPendingText =>
      'Estamos conferindo seus documentos. Avisamos assim que terminar.';

  @override
  String get kycPendingTitle => 'Verificação em análise';

  @override
  String get kycPrivacy =>
      'Seus documentos ficam criptografados e servem só para verificação.';

  @override
  String get kycRejectedShort => 'Recusada';

  @override
  String get kycRejectedText =>
      'Não conseguimos confirmar seus dados. Envie novos documentos.';

  @override
  String get kycRejectedTitle => 'Verificação recusada';

  @override
  String get kycSubtitle =>
      'Foto do documento e uma selfie rápida para comparação facial.';

  @override
  String get kycTitle => 'Verificação de identidade';

  @override
  String get liveBadge => 'Ao vivo';

  @override
  String get loading => 'Carregando';

  @override
  String get locateMe => 'Minha localização';

  @override
  String get locationConsentText =>
      'Para andar, precisamos da sua localização durante o aluguel. Ela só é usada com uma corrida ativa.';

  @override
  String get loginCognitoPending =>
      'A entrada pelo Cognito ainda não está configurada neste ambiente.';

  @override
  String get loginDevHint =>
      'Modo de desenvolvimento: informe um e-mail para entrar.';

  @override
  String get loginTitle => 'Entrar';

  @override
  String get mandatory => 'Obrigatório';

  @override
  String get message => 'Mensagem';

  @override
  String get needHelp => 'Preciso de ajuda';

  @override
  String get newConversation => 'Nova conversa';

  @override
  String get notNow => 'Agora não';

  @override
  String get openClaim => 'Abrir sinistro';

  @override
  String get pause => 'Travar moto';

  @override
  String get moreOptions => 'Mais opções';

  @override
  String get pausedBadge => 'Travada';

  @override
  String get planTitle => 'Escolha seu plano';

  @override
  String get privacy => 'Privacidade e dados';

  @override
  String get privacyIntro =>
      'Você controla seus dados. Pode exportar uma cópia ou excluir sua conta quando quiser.';

  @override
  String get problemBattery => 'Bateria';

  @override
  String get problemBrake => 'Freio';

  @override
  String get problemLights => 'Luzes';

  @override
  String get problemOther => 'Outro';

  @override
  String get problemTire => 'Pneu';

  @override
  String get refreshStatus => 'Atualizar status';

  @override
  String get rentalInProgress => 'Corrida em andamento';

  @override
  String get rentalOngoingBadge => 'Em andamento';

  @override
  String get receiptAfterRideEnds =>
      'O resumo fica disponível quando a corrida terminar.';

  @override
  String get reportProblem => 'Reportar problema';

  @override
  String get reportSentTitle => 'Problema reportado';

  @override
  String get reportTitle => 'Qual o problema?';

  @override
  String get reservationActive => 'Moto reservada';

  @override
  String get resume => 'Retomar';

  @override
  String get retry => 'Tentar de novo';

  @override
  String get returnVehicle => 'Devolver moto';

  @override
  String get rideLive => 'Em corrida';

  @override
  String get ridePaused => 'Moto travada';

  @override
  String get rideTitle => 'Corrida';

  @override
  String get selfiePhoto => 'Selfie com prova de vida';

  @override
  String get selfiePhotoHint => 'Olhe para a câmera em local iluminado';

  @override
  String get send => 'Enviar';

  @override
  String get sendForReview => 'Enviar para análise';

  @override
  String get sendRating => 'Enviar avaliação';

  @override
  String get sending => 'Enviando…';

  @override
  String get shareTrip => 'Compartilhar trajeto';

  @override
  String get shareWithContact => 'Enviar localização a um contato';

  @override
  String get signIn => 'Entrar';

  @override
  String get signOut => 'Sair';

  @override
  String get sosText =>
      'Sua localização em tempo real é compartilhada enquanto o SOS estiver ativo.';

  @override
  String get sosTitle => 'SOS';

  @override
  String get subject => 'Assunto';

  @override
  String get summary => 'Resumo';

  @override
  String get summaryTitle => 'Resumo da corrida';

  @override
  String get support => 'Suporte';

  @override
  String get supportEmpty => 'Nenhuma conversa ainda';

  @override
  String get thanksRating => 'Obrigado pela avaliação';

  @override
  String get trackingNotificationText =>
      'Sua localização é usada só enquanto a corrida está ativa.';

  @override
  String get trackingNotificationTitle => 'Corrida em andamento';

  @override
  String get typeMessage => 'Digite sua mensagem';

  @override
  String get verificationTitle => 'Verificação de identidade';

  @override
  String get viewReceipt => 'Ver resumo';

  @override
  String get waitingLock => 'Aguardando a moto travar';

  @override
  String get waitingLockText =>
      'Deixe a moto parada, em lugar aberto. O GPS da moto confirma a parada antes de travar.';

  @override
  String get welcomeSubtitle =>
      'Escolha a moto no app e retire no galpão. Por dia, semana ou mês.';

  @override
  String get wellbeingTitle => 'Você está bem?';

  @override
  String get yourLocation => 'Sua localização';

  @override
  String get pickupAtLabel => 'Retire em';

  @override
  String get zoneNotice => 'Aviso de zona';

  @override
  String reservationRemaining(String time) {
    return 'Reserva expira em $time';
  }

  @override
  String speedSemantics(int speed, int limit) {
    return 'Velocidade $speed quilômetros por hora, limite $limit';
  }

  @override
  String speedUnit(int limit) {
    return 'km/h · limite $limit';
  }

  @override
  String starsLabel(int n) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: '$n estrelas',
      one: '1 estrela',
    );
    return '$_temp0';
  }

  @override
  String stepOf(int n, int total) {
    return 'Passo $n de $total';
  }

  @override
  String unreadMessages(int n) {
    String _temp0 = intl.Intl.pluralLogic(
      n,
      locale: localeName,
      other: '$n mensagens novas',
      one: '1 mensagem nova',
    );
    return '$_temp0';
  }

  @override
  String vehicleCode(String code) {
    return 'Moto $code';
  }

  @override
  String get lockNotConfirmed => 'Não conseguimos confirmar a trava';

  @override
  String get lockNotConfirmedText =>
      'A moto ainda não confirmou que travou. Deixe-a parada e tente encerrar de novo, volte para a corrida ou fale com o suporte.';

  @override
  String get contactSupport => 'Falar com o suporte';

  @override
  String get realtimeOffline => 'Sem conexão em tempo real';

  @override
  String get locationRationaleTitle => 'Galpão mais perto';

  @override
  String get locationRationaleText =>
      'Usamos sua localização para mostrar o galpão Volti mais perto de você e, durante o aluguel, para sua segurança. Fora do aluguel, não rastreamos você. Na próxima tela o sistema vai pedir a permissão.';

  @override
  String get allowLocation => 'Continuar';

  @override
  String get birthInvalid => 'Data inválida. Use dd/mm/aaaa.';

  @override
  String get cpfInvalid => 'CPF inválido. Confira os 11 dígitos.';

  @override
  String get nameRequired => 'Informe seu nome completo.';

  @override
  String get kycResend => 'Enviar de novo';

  @override
  String get birthUnderage => 'É preciso ter 18 anos ou mais.';

  @override
  String get historyEmptyTitle => 'Nenhuma corrida ainda';

  @override
  String get supportEmptyText =>
      'Quando precisar, abra uma conversa. A equipe responde por aqui mesmo.';

  @override
  String get sosHint => 'Ligar para o suporte ou compartilhar sua localização';

  @override
  String get realtimeOfflineText => 'A corrida continua. Estamos reconectando.';

  @override
  String get pickTitle => 'Escolha sua moto';

  @override
  String get pickAllModels => 'Todas';

  @override
  String get pickModelFilters => 'Filtrar por modelo';

  @override
  String get selectABike => 'Selecione uma moto';

  @override
  String rangeSemantics(int km) {
    return 'autonomia de cerca de $km quilômetros';
  }

  @override
  String get blockKycPending =>
      'Você pode reservar depois da aprovação dos seus documentos.';

  @override
  String get blockKycRejected =>
      'Sua verificação foi recusada. Envie novos documentos em Conta.';

  @override
  String get blockDelinquent =>
      'Há uma pendência na sua conta. Fale com o balcão da Volti.';

  @override
  String get blockActiveReservation => 'Você já tem uma reserva ativa.';

  @override
  String get blockActiveRental => 'Você está com uma corrida em andamento.';

  @override
  String get pickEmptyModel => 'Nenhuma moto deste modelo por perto';

  @override
  String get pickEmptyModelText => 'Escolha outro modelo ou veja todas.';

  @override
  String get chooseBike => 'Escolher moto';

  @override
  String get promoPassTitle => 'Planos no galpão';

  @override
  String get promoPassText =>
      'Diária, semanal e mensal são contratados no balcão, com o contrato.';

  @override
  String get nearYou => 'Perto de você';

  @override
  String batterySemantics(int pct) {
    return 'bateria $pct por cento';
  }

  @override
  String get coverageBasicLong => 'Seguro básico';

  @override
  String get coverageFullLong => 'Seguro completo';

  @override
  String get unpauseRide => 'Destravar';

  @override
  String get zoneReducedSpeed => 'Velocidade reduzida';

  @override
  String get zoneForbidden => 'Área proibida';

  @override
  String get zoneOperationEdge => 'Limite da área de operação';

  @override
  String get wellbeingLead => 'Detectamos uma possível queda. Sem resposta em ';

  @override
  String get wellbeingTail => ', acionamos o suporte.';

  @override
  String get wellbeingTimedOut => 'Sem resposta: acionamos o suporte.';

  @override
  String get addEmergencyContact => 'Cadastrar contato de emergência';

  @override
  String get noEmergencyContactHint =>
      'Com um contato salvo, o link vai direto para ele.';

  @override
  String get reportOnly => 'Só reportar';

  @override
  String get returnPointTitle => 'Ponto de devolução';

  @override
  String get returnOutsideShort => 'Fora dos pontos verdes';

  @override
  String get returnCheckingShort => 'Procurando pontos de devolução';

  @override
  String get returnStepPhoto => 'Passo 1 de 2 · Foto';

  @override
  String get returnStepLock => 'Passo 2 de 2 · Travar';

  @override
  String get returnPhotoTitle => 'Fotografe a moto estacionada';

  @override
  String get takePhoto => 'Tirar foto';

  @override
  String get returnPhotoHintDesign => 'Mostre a moto inteira e a calçada livre';

  @override
  String get returnZoneRule =>
      'Fora dos pontos verdes não é possível encerrar pelo app.';

  @override
  String get returnTestEnd => 'Encerrar aqui (teste)';

  @override
  String get returnTestEndHint =>
      'Ignora o ponto verde · só na versão de teste';

  @override
  String get returnOutsideBlocked =>
      'Leve a moto até uma área verde do mapa para encerrar. Fora dela, encerrar só com o suporte.';

  @override
  String get lockAndEnd => 'Travar e encerrar';

  @override
  String get confirmingLock => 'Confirmando…';

  @override
  String get returnPinLabel => 'Ponto de devolução mais próximo';

  @override
  String get rideFinished => 'Corrida finalizada';

  @override
  String get rideFinishedText => 'Moto travada.';

  @override
  String get rateRideTrip => 'Como foi a moto e a viagem?';

  @override
  String get ratingCommentHint => 'Comentário (opcional)';

  @override
  String get finishSummary => 'Concluir';

  @override
  String zoneTitle(String name, int limit) {
    return '$name · limite $limit km/h';
  }

  @override
  String secondsShort(int seconds) {
    return '$seconds s';
  }

  @override
  String shareWithNamedContact(String name) {
    return 'Enviar localização para $name';
  }

  @override
  String returnInsideZone(String name) {
    return '$name · você está dentro';
  }

  @override
  String returnZonesMap(int count) {
    return 'Mapa com $count pontos de devolução';
  }

  @override
  String shareLocationMessageTimed(String url) {
    return 'Estou numa corrida Volti e preciso de ajuda. Minha localização (link válido por 1 h): $url';
  }

  @override
  String get adultBadge => '18+';

  @override
  String get attachmentFailed =>
      'Não foi possível enviar o anexo. Toque nele para tentar de novo.';

  @override
  String attachmentFailedLabel(int n) {
    return 'Anexo $n: falhou, toque para tentar de novo';
  }

  @override
  String attachmentRemove(int n) {
    return 'Remover anexo $n';
  }

  @override
  String get attachmentRetryFirst =>
      'Reenvie ou remova os anexos que falharam.';

  @override
  String attachmentSentLabel(int n) {
    return 'Anexo $n: enviado';
  }

  @override
  String get attachmentUploading => 'Enviando anexo…';

  @override
  String attachmentUploadingLabel(int n) {
    return 'Anexo $n: enviando';
  }

  @override
  String get chatAttach => 'Anexar foto';

  @override
  String chatAttachments(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count fotos anexadas',
      one: '1 foto anexada',
    );
    return '$_temp0';
  }

  @override
  String get chatPhotoOnly => 'Foto anexada';

  @override
  String get chatSupportAgent => 'Suporte Volti';

  @override
  String get chatYou => 'Você';

  @override
  String get claimAddMorePhoto => 'Adicionar outra foto';

  @override
  String get claimAddMorePoliceReport => 'Adicionar outra página do BO';

  @override
  String get claimAddPhoto => 'Tirar foto';

  @override
  String get claimAddPoliceReport => 'Fotografar o boletim de ocorrência';

  @override
  String claimAttachmentsFull(int max) {
    return 'Limite de $max anexos atingido.';
  }

  @override
  String get claimDescriptionHint => 'Onde, quando e como aconteceu';

  @override
  String get claimIntro =>
      'O sinistro vai para a seguradora parceira. Quanto mais detalhes e fotos, mais rápida a análise.';

  @override
  String claimMinChars(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Faltam $count caracteres',
      one: 'Falta 1 caractere',
    );
    return '$_temp0 (mínimo de 10)';
  }

  @override
  String get claimPhotoCaptureHint => 'Mostre os danos, a moto e o local';

  @override
  String claimPhotosHint(int max) {
    return 'Até $max anexos no total, contando o boletim de ocorrência.';
  }

  @override
  String get claimPhotosTitle => 'Fotos';

  @override
  String get claimPoliceReportHint =>
      'Opcional. Se você registrou um BO, fotografe as páginas.';

  @override
  String get claimPoliceReportRecommended =>
      'Em furto ou acidente, o boletim de ocorrência agiliza a análise. Fotografe as páginas.';

  @override
  String get claimPoliceReportTitle => 'Boletim de ocorrência (BO)';

  @override
  String get claimSend => 'Enviar sinistro';

  @override
  String get claimTypeTitle => 'O que aconteceu?';

  @override
  String get consentsRow => 'Consentimentos e privacidade';

  @override
  String get downloadMyData => 'Baixar meus dados';

  @override
  String get emergencyName => 'Nome do contato';

  @override
  String get emergencyNameRequired => 'Informe o nome do contato';

  @override
  String get emergencyNameTooLong => 'Use até 120 caracteres';

  @override
  String get emergencyPhone => 'Celular do contato';

  @override
  String get emergencyPhoneHint =>
      'Com DDD. Para outro país, comece com + e o código do país.';

  @override
  String get emergencyPhoneInvalid => 'Celular inválido. Use DDD + número.';

  @override
  String get emergencyRowEmpty => 'Cadastre para usar no SOS';

  @override
  String get emergencySaved => 'Contato de emergência salvo';

  @override
  String get emergencyTitle => 'Contato de emergência';

  @override
  String get emergencyWhyText =>
      'No SOS da corrida, enviamos sua localização em tempo real direto para esta pessoa.';

  @override
  String get emergencyWhyTitle => 'Para que serve';

  @override
  String get groupHelp => 'Ajuda';

  @override
  String get groupPrivacy => 'Privacidade (LGPD)';

  @override
  String get groupTrips => 'Viagens';

  @override
  String get helpFaq1Title => 'Como destravo uma moto?';

  @override
  String get helpFaq1Text =>
      'Escolha uma moto na lista e pré-reserve. Mostre o QR da reserva no galpão para retirar a moto (plano, seguro e contrato são feitos no balcão), confira as fotos e o estado dela e toque em Aceitar e destravar.';

  @override
  String get helpFaq3Title => 'Como encerro a corrida?';

  @override
  String get helpFaq3Text =>
      'Devolva a moto no galpão, onde o operador confere a entrega, ou pare dentro de um ponto de devolução (área verde no mapa), fotografe a moto estacionada e toque em Travar e encerrar. Se a bateria estiver baixa, troque-a por QR numa estação, durante a corrida, em Trocar bateria.';

  @override
  String get helpFaq5Title => 'Sofri um acidente. E agora?';

  @override
  String get helpFaq5Text =>
      'Durante a corrida, toque em SOS. Depois, abra um sinistro em Conta > Sinistros, com fotos e o boletim de ocorrência.';

  @override
  String get helpStillNeed => 'Não achou a resposta? Fale com a equipe.';

  @override
  String get historyPickHint =>
      'Escolha a corrida para a qual quer abrir um sinistro.';

  @override
  String get historyPickTitle => 'Escolha a corrida';

  @override
  String get historyTitle => 'Histórico de corridas';

  @override
  String get kycNotVerified => 'Não verificada';

  @override
  String get kycVerified => 'Verificada';

  @override
  String get remove => 'Remover';

  @override
  String get requestsClaims => 'Sinistros';

  @override
  String get requestsClaimsEmpty => 'Nenhum sinistro aberto.';

  @override
  String get requestsNew => 'Novo sinistro';

  @override
  String get requestsTitle => 'Sinistros';

  @override
  String get retryShort => 'Tentar';

  @override
  String get save => 'Salvar';

  @override
  String get statusApproved => 'Aprovado';

  @override
  String get statusPaid => 'Concluído';

  @override
  String get statusRejected => 'Recusado';

  @override
  String get statusSubmitted => 'Enviado';

  @override
  String get statusUnderReview => 'Em análise';

  @override
  String get supportChat => 'Chat com o suporte';

  @override
  String get trafficRules => 'Regras de trânsito para autopropelidos';

  @override
  String get trafficRulesTitle => 'Regras de trânsito';

  @override
  String get emergencyConsentLabel =>
      'Tenho autorização desta pessoa para receber minha localização em emergências';

  @override
  String get emergencyConsentText =>
      'Só compartilhamos sua localização com este contato quando você aciona o SOS. Confirme que a pessoa concorda em receber esses avisos.';

  @override
  String get welcomePhone => 'Continuar com celular';

  @override
  String get welcomeApple => 'Apple';

  @override
  String get welcomeAppleLabel => 'Entrar com Apple';

  @override
  String get welcomeGoogle => 'Google';

  @override
  String get welcomeGoogleLabel => 'Entrar com Google';

  @override
  String get welcomeDevHint =>
      'Modo dev: celular aceita o código 123456; Google e Apple só funcionam com o Cognito.';

  @override
  String get welcomeSocialDevOnly =>
      'No modo dev, Google e Apple não estão disponíveis. Entre com celular ou e-mail.';

  @override
  String get socialSignInError => 'Não foi possível entrar. Tente de novo.';

  @override
  String get otpPhoneTitle => 'Seu celular';

  @override
  String get otpPhoneSubtitle =>
      'Vamos mandar um código por SMS para confirmar que é você.';

  @override
  String get otpPhoneLabel => 'Celular com DDD';

  @override
  String get otpPhoneInvalid =>
      'Informe um celular com DDD, ex.: (11) 98765-4321.';

  @override
  String get otpEmailTitle => 'Seu e-mail';

  @override
  String get otpEmailSubtitle =>
      'Vamos mandar um código por e-mail para confirmar que é você.';

  @override
  String get otpEmailInvalid => 'Informe um e-mail válido.';

  @override
  String get otpSend => 'Enviar código';

  @override
  String get otpCodeTitle => 'Digite o código';

  @override
  String otpCodeSentSms(int count, String destination) {
    return 'Enviamos $count dígitos por SMS para $destination.';
  }

  @override
  String otpCodeSentEmail(int count, String destination) {
    return 'Enviamos $count dígitos por e-mail para $destination.';
  }

  @override
  String otpCodeLabel(int count) {
    return 'Código de $count dígitos';
  }

  @override
  String get otpNotReceived => 'Não chegou?';

  @override
  String otpResendIn(String time) {
    return 'Reenviar em $time';
  }

  @override
  String get otpResend => 'Reenviar código';

  @override
  String otpSendIn(String time) {
    return 'Enviar código em $time';
  }

  @override
  String get otpAccountConfirmed =>
      'Conta confirmada. Enviamos um novo código para entrar.';

  @override
  String get otpResent => 'Enviamos um novo código.';

  @override
  String get otpConfirm => 'Confirmar';

  @override
  String get otpEditDestination => 'Corrigir';

  @override
  String get otpDevHint => 'Modo dev: o código é 123456.';

  @override
  String get otpErrorInvalid => 'Código inválido. Confira e tente de novo.';

  @override
  String get otpErrorExpired => 'O código expirou. Peça um novo.';

  @override
  String get otpErrorTooMany =>
      'Muitas tentativas. Aguarde alguns minutos e tente de novo.';

  @override
  String get otpErrorDestination =>
      'Não conseguimos enviar para esse contato. Confira e tente de novo.';

  @override
  String get cpfInvalidShort => 'CPF inválido';

  @override
  String get docsAlreadySent => 'Documentos já enviados para análise.';

  @override
  String get onboardingSentToast =>
      'Cadastro enviado. Verificação em até 2 min.';

  @override
  String get navigateFailed => 'Não foi possível abrir o app de mapas.';

  @override
  String get scanQr => 'Escanear QR';

  @override
  String get reserve => 'Reservar';

  @override
  String get reservationCanceled => 'Reserva cancelada';

  @override
  String get offlineTitle => 'Sem conexão';

  @override
  String get offlineText => 'Tentando reconectar. Algumas ações podem falhar.';

  @override
  String get thanksForRiding => 'Obrigado por andar de Volti';

  @override
  String depotCardTitle(String district) {
    return 'Galpão Volti · $district';
  }

  @override
  String depotAvailable(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count motos disponíveis',
      one: '1 moto disponível',
      zero: 'nenhuma moto disponível',
    );
    return '$_temp0';
  }

  @override
  String depotOpenUntil(String time) {
    return 'Aberto até $time';
  }

  @override
  String depotClosedOpens(String day, String time) {
    return 'Fechado · abre $day às $time';
  }

  @override
  String get depotClosed => 'Fechado';

  @override
  String get dayToday => 'Hoje';

  @override
  String get dayTomorrow => 'Amanhã';

  @override
  String get dayTodayLower => 'hoje';

  @override
  String get dayTomorrowLower => 'amanhã';

  @override
  String weekdayShort(String weekday) {
    String _temp0 = intl.Intl.selectLogic(weekday, {
      '0': 'dom.',
      '1': 'seg.',
      '2': 'ter.',
      '3': 'qua.',
      '4': 'qui.',
      '5': 'sex.',
      '6': 'sáb.',
      'other': '',
    });
    return '$_temp0';
  }

  @override
  String dayChip(String weekday, String date) {
    return '$weekday $date';
  }

  @override
  String dayChipClosed(String label) {
    return '$label · Fechado';
  }

  @override
  String get depotPicker => 'Escolha o galpão';

  @override
  String depotPinSemantics(String name) {
    return 'Galpão $name';
  }

  @override
  String swapStationSemantics(String name) {
    return 'Estação de troca de bateria $name';
  }

  @override
  String get depotsEmpty => 'Nenhum galpão disponível';

  @override
  String get depotsEmptyText => 'Tente de novo em instantes.';

  @override
  String pickDepotCount(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count motos no galpão',
      one: '1 moto no galpão',
      zero: 'Nenhuma moto no galpão',
    );
    return '$_temp0';
  }

  @override
  String get pickDepotEmpty => 'Nenhuma moto no galpão agora';

  @override
  String get pickDepotEmptyText => 'Volte mais tarde ou escolha outro galpão.';

  @override
  String vehicleModelCode(String model, String code) {
    return '$model · $code';
  }

  @override
  String get insuranceTitle => 'Seguro';

  @override
  String get pickupTitle => 'Retirada';

  @override
  String get pickupNow => 'Retirar agora';

  @override
  String pickupNowUntil(String time) {
    return 'Até $time';
  }

  @override
  String get pickupNowClosed => 'O galpão está fechado agora';

  @override
  String get pickupSchedule => 'Agendar';

  @override
  String get pickupScheduleHint =>
      'Escolha dia e hora no funcionamento do galpão';

  @override
  String get pickupDay => 'Dia';

  @override
  String get pickupTime => 'Horário';

  @override
  String get pickupNoSlots => 'Sem horários neste dia';

  @override
  String get pickupChooseTime => 'Escolha um horário';

  @override
  String get pickupPreReserveTitle => 'Pré-reserva';

  @override
  String get pickupPreReserve => 'Pré-reservar';

  @override
  String get pickupVehicleLine => 'Moto';

  @override
  String get pickupDepotLine => 'Galpão';

  @override
  String get pickupCounterNote =>
      'Leve documento com foto. O contrato é feito no galpão.';

  @override
  String get pickupConsentRequired =>
      'Sem o consentimento de localização não dá para pré-reservar.';

  @override
  String get pickupLocationConsentTitle =>
      'Permitir localização durante o aluguel';

  @override
  String get cancelPreReservationFree => 'Cancelar pré-reserva';

  @override
  String get handoverCounterNote =>
      'O atendente inicia o aluguel depois do contrato no balcão. A corrida abre aqui sozinha.';

  @override
  String get vehicleJustTaken => 'Essa moto acabou de ser reservada';

  @override
  String get depotReservationTitle => 'Pré-reserva confirmada';

  @override
  String get reservationQrHint => 'Mostre este código no galpão';

  @override
  String get reservationQrLabel => 'QR da pré-reserva';

  @override
  String reservationPickupUntil(String time) {
    return 'Retire até $time';
  }

  @override
  String reservationScheduledAt(String day, String time) {
    return 'Retirada $day às $time';
  }

  @override
  String reservationGrace(String time) {
    return 'Tolerância até $time';
  }

  @override
  String get howToGetThere => 'Como chegar';

  @override
  String get cancelReservation => 'Cancelar pré-reserva';

  @override
  String get reservationTestHandover => 'Retirar moto (teste)';

  @override
  String get reservationTestHandoverHint =>
      'Simula a equipe do galpão · só na versão de teste';

  @override
  String get cancelReservationTitle => 'Cancelar a pré-reserva?';

  @override
  String get cancelReservationText =>
      'A moto volta a ficar disponível para outros clientes.';

  @override
  String get keepReservation => 'Manter pré-reserva';

  @override
  String get reservationInHandover =>
      'Sua moto está sendo preparada no galpão.';

  @override
  String get reservationNotFound => 'Reserva não encontrada';

  @override
  String get reservationNotFoundText =>
      'Ela pode ter sido cancelada ou expirado.';

  @override
  String get goHome => 'Ir para o início';

  @override
  String get returnLockTitle => 'Trave e encerre';

  @override
  String get returnInsideRule =>
      'Parece que a moto está num ponto verde. Se estiver, dá para encerrar aqui.';

  @override
  String get returnOutsideRejected =>
      'A moto precisa estar dentro da área verde para encerrar (vale a posição da moto, não a do seu celular). Leve a moto até lá ou devolva no galpão. Encerrar fora da área só com o suporte.';

  @override
  String get returnGoDepot => 'Devolver no galpão';

  @override
  String get handoverVehicleOffline =>
      'Não conseguimos falar com a moto agora. Tente de novo em instantes ou fale com o operador.';

  @override
  String get reservationNoCode =>
      'Não conseguimos carregar o QR da reserva. Tente de novo antes de ir ao galpão.';

  @override
  String get handoverTitle => 'Sua moto está sendo preparada';

  @override
  String handoverIntro(String operator, String code) {
    return '$operator está preparando a $code para você. Confira a vistoria enquanto faz o contrato no balcão.';
  }

  @override
  String handoverIntroNoOperator(String code) {
    return 'A $code está sendo preparada para você. Confira a vistoria enquanto faz o contrato no balcão.';
  }

  @override
  String get handoverPhotos => 'Fotos da saída';

  @override
  String handoverPhotoLabel(int n, int total) {
    return 'Foto $n de $total da moto';
  }

  @override
  String get handoverNoPhotos => 'Esta entrega veio sem fotos.';

  @override
  String handoverBatterySerial(String serial) {
    return 'Bateria nº $serial';
  }

  @override
  String get handoverChecklist => 'Checklist de saída';

  @override
  String get handoverItemOk => 'Ok';

  @override
  String get handoverItemProblem => 'Com problema';

  @override
  String handoverItemSemantics(String item, String state) {
    return '$item: $state';
  }

  @override
  String get handoverItemFreios => 'Freios';

  @override
  String get handoverItemLuzes => 'Luzes';

  @override
  String get handoverItemPneus => 'Pneus';

  @override
  String get handoverItemBuzina => 'Buzina';

  @override
  String get handoverItemPainel => 'Painel';

  @override
  String get handoverItemCarenagem => 'Carenagem';

  @override
  String get handoverNotFound => 'Essa entrega não foi encontrada.';

  @override
  String get handoverDisputedTitle => 'Problema apontado';

  @override
  String get handoverDisputedText => 'O suporte vai falar com você.';

  @override
  String handoverDisputedReason(String reason) {
    return 'Você disse: $reason';
  }

  @override
  String get handoverAcceptedTitle => 'Moto liberada';

  @override
  String get handoverAcceptedText => 'Seu aluguel já começou.';

  @override
  String get handoverGoToRide => 'Ir para a corrida';

  @override
  String get handoverCanceledTitle => 'Entrega cancelada';

  @override
  String get handoverCanceledText => 'Fale com o operador no galpão.';

  @override
  String get reservationSeeHandover => 'Acompanhar a vistoria';

  @override
  String get swapBattery => 'Trocar bateria';

  @override
  String get swapBatteryText =>
      'Troque no galpão, com o operador, ou numa estação. Toque para abrir a rota.';

  @override
  String get swapAtDepot => 'Troca com o operador';

  @override
  String swapAvailable(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count baterias disponíveis',
      one: '1 bateria disponível',
      zero: 'sem baterias disponíveis',
    );
    return '$_temp0';
  }

  @override
  String get swapStationsEmpty => 'Nenhuma estação de bateria encontrada.';

  @override
  String get swapDirectionsHint => 'Abre a rota no app de mapas';

  @override
  String get returnModePoint => 'Ponto verde';

  @override
  String get returnModeDepot => 'Galpão';

  @override
  String get returnModeLabel => 'Onde devolver';

  @override
  String get returnDepotTitle => 'Devolver no galpão';

  @override
  String get returnDepotText =>
      'Leve a moto ao galpão e entregue ao operador. Ele faz o checklist de chegada e encerra o aluguel; o resumo abre aqui.';

  @override
  String get returnDepotWaiting => 'Aguardando o operador registrar a chegada…';

  @override
  String get returnDepotMissing => 'Não encontramos o galpão. Tente de novo.';

  @override
  String get pickContinueLabel => 'Continuar';

  @override
  String pickContinueBike(String model, String code) {
    return '$model · $code';
  }

  @override
  String nearDepot(String depot) {
    return 'Perto do $depot';
  }

  @override
  String get welcomeTitleLead => 'Pegue uma moto';

  @override
  String get welcomeTitleAccent => 'e vá.';

  @override
  String get welcomeOr => 'ou entre com';

  @override
  String get welcomeEmail => 'E-mail';

  @override
  String get welcomeTermsPrefix => 'Ao continuar, você aceita os ';

  @override
  String get welcomeTermsLink => 'termos de uso';

  @override
  String get welcomeTermsMiddle => ' e a ';

  @override
  String get welcomePrivacyLink => 'política de privacidade';

  @override
  String get welcomeTermsSuffix => '.';

  @override
  String get welcomeLegalUnavailable =>
      'Este documento ainda não está publicado neste ambiente.';

  @override
  String get welcomeLegalOpenError =>
      'Não foi possível abrir o link. Tente de novo.';

  @override
  String get buttonBusy => 'Carregando…';

  @override
  String get buttonDone => 'Concluído';

  @override
  String get welcomeHeroPickupTitle => 'Retire no galpão';

  @override
  String get welcomeHeroPickupText => 'Escolha no app, retire no galpão';

  @override
  String get welcomeHeroPlansTitle => 'Planos diário, semanal e mensal';

  @override
  String get welcomeHeroPlansText => 'ou por minuto e hora';

  @override
  String get welcomeHeroInsuranceTitle => 'Seguro incluso';

  @override
  String get welcomeHeroInsuranceText =>
      'Troca de bateria no galpão e nas estações';

  @override
  String get pickDetails => 'Ver detalhes';

  @override
  String get pickCollapse => 'Recolher';

  @override
  String get pickSpecCategory => 'Categoria';

  @override
  String get pickSpecPower => 'Potência';

  @override
  String get pickSpecSpeed => 'Velocidade máxima';

  @override
  String get pickSpecBattery => 'Bateria e autonomia';

  @override
  String pickSpecBatteryValue(int pct, int km) {
    return '$pct% · ~$km km';
  }

  @override
  String get pickSpecCode => 'Código';

  @override
  String get pickDetailsShort => 'Detalhes';

  @override
  String get stationsToggle => 'Pontos de troca de bateria';

  @override
  String get stationsSheetTitle => 'Troca de bateria';

  @override
  String get stationsEmpty => 'Nenhum ponto de troca por perto';

  @override
  String stationAvailability(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count baterias disponíveis',
      one: '1 bateria disponível',
      zero: 'Sem baterias no momento',
    );
    return '$_temp0';
  }

  @override
  String get stationOpen24h => 'Aberto 24h';

  @override
  String get stationShowOnMapHint => 'Mostra o ponto no mapa';

  @override
  String stationMarkerSemantics(String name, String availability) {
    return '$name: $availability';
  }

  @override
  String stationDirectionsSemantics(String name) {
    return 'Como chegar a $name';
  }

  @override
  String get stationsCloseSemantics => 'Fechar pontos de troca';

  @override
  String get homeReservationTitle => 'Pré-reserva confirmada';

  @override
  String homeReservationScheduled(String day, String time) {
    return 'Retirada agendada · $day às $time';
  }

  @override
  String get homeReservationHandover => 'Sua moto está sendo preparada';

  @override
  String get homeReservationExpired => 'O prazo de retirada acabou';

  @override
  String get homeReservationShowQr => 'Ver QR da reserva';

  @override
  String homeReservationRemaining(int minutes) {
    String _temp0 = intl.Intl.pluralLogic(
      minutes,
      locale: localeName,
      other: 'Faltam $minutes minutos',
      one: 'Falta 1 minuto',
      zero: 'Falta menos de 1 minuto',
    );
    return '$_temp0';
  }

  @override
  String homeReservationA11yNow(String vehicle, String time) {
    return 'Pré-reserva da $vehicle, retire até $time';
  }

  @override
  String homeReservationA11yScheduled(String vehicle, String day, String time) {
    return 'Pré-reserva da $vehicle, retirada agendada $day às $time';
  }

  @override
  String homeReservationA11yHandover(String vehicle) {
    return 'Pré-reserva da $vehicle, sua moto está sendo preparada';
  }

  @override
  String homeReservationA11yExpired(String vehicle) {
    return 'Pré-reserva da $vehicle, o prazo de retirada acabou';
  }

  @override
  String swapNearbyTitle(String station) {
    return 'Você está na $station';
  }

  @override
  String get swapNearbyAction => 'Trocar bateria';

  @override
  String get swapHere => 'Trocar aqui';

  @override
  String swapHereSemantics(String station) {
    return 'Trocar a bateria na $station';
  }

  @override
  String get swapResumeTitle => 'Troca de bateria em andamento';

  @override
  String get swapResumeText => 'Toque para ver em que passo está.';

  @override
  String get swapResumeAction => 'Continuar';

  @override
  String get swapScanTitle => 'Escanear QR da estação';

  @override
  String get swapScanHint => 'Aponte a câmera para o QR colado na estação.';

  @override
  String get swapScanDenied =>
      'Sem acesso à câmera. Permita a câmera nas configurações do aparelho ou digite o código impresso abaixo do QR.';

  @override
  String get swapScanUnavailable =>
      'Não foi possível abrir a câmera. Digite o código impresso abaixo do QR.';

  @override
  String get swapManualLabel => 'Código da estação';

  @override
  String get swapManualHint => 'Ex.: vst1.…';

  @override
  String get swapManualContinue => 'Continuar';

  @override
  String get swapManualToggle => 'Digitar o código';

  @override
  String swapConfirmTitle(String vehicle) {
    return 'Trocar a bateria da $vehicle aqui?';
  }

  @override
  String swapConfirmAvailable(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Baterias disponíveis: $count',
      one: 'Baterias disponíveis: 1',
      zero: 'Baterias disponíveis: nenhuma',
    );
    return '$_temp0';
  }

  @override
  String swapConfirmBatteryHigh(int pct) {
    return 'Sua bateria está em $pct%. Trocar mesmo assim?';
  }

  @override
  String get swapConfirmSteps =>
      'A estação abre uma vaga vazia: devolva a bateria descarregada e pegue a carregada que ela liberar.';

  @override
  String get swapOpenSlot => 'Abrir compartimento';

  @override
  String get swapSeeOpen => 'Ver troca em andamento';

  @override
  String get swapLocationNeeded =>
      'Precisamos da sua localização para confirmar que você está na estação.';

  @override
  String get swapErrorInvalidQr =>
      'QR inválido. Confira se é o QR de uma estação Volti.';

  @override
  String get swapErrorTooFar =>
      'Você precisa estar a até 50 m da estação. Chegue mais perto e tente de novo.';

  @override
  String get swapErrorMoving =>
      'Pare e trave a moto antes de trocar a bateria.';

  @override
  String get swapErrorNoBattery =>
      'Esta estação está sem baterias carregadas agora. Tente outra estação.';

  @override
  String swapErrorClosed(String hours) {
    return 'Esta estação está fechada agora ($hours).';
  }

  @override
  String get swapErrorUnavailable =>
      'Esta estação não está disponível agora. Tente outra estação.';

  @override
  String get swapErrorOpen => 'Você já tem uma troca de bateria em andamento.';

  @override
  String get swapErrorRentalNotActive =>
      'A troca só pode ser feita com um aluguel em andamento.';

  @override
  String get swapNoRental =>
      'Você precisa de um aluguel em andamento para trocar a bateria.';

  @override
  String get swapProgressTitle => 'Troca de bateria';

  @override
  String get swapStepOpening => 'Abrindo uma vaga…';

  @override
  String get swapStepOpeningText =>
      'A estação está abrindo uma vaga vazia para você.';

  @override
  String swapStepAwaiting(int slot) {
    return 'Devolva a bateria na vaga $slot';
  }

  @override
  String get swapStepAwaitingNoSlot => 'Devolva a bateria na vaga aberta';

  @override
  String get swapStepAwaitingText =>
      'Tire a bateria descarregada da moto, coloque na vaga e feche a porta.';

  @override
  String get swapStepReturned => 'Bateria recebida';

  @override
  String get swapStepReturnedText =>
      'Feche a porta da vaga. A estação vai liberar uma bateria carregada.';

  @override
  String get swapStepReleasing => 'Pegue a bateria carregada';

  @override
  String get swapStepReleasingText =>
      'Retire a bateria liberada e encaixe na moto.';

  @override
  String swapDoneTitle(int pct) {
    return 'Bateria trocada · $pct%';
  }

  @override
  String get swapDoneText =>
      'Tudo certo. A autonomia da moto já foi atualizada.';

  @override
  String swapStepSemantics(int current, int total) {
    return 'Passo $current de $total';
  }

  @override
  String swapTimeLeft(String time) {
    return 'Prazo: $time';
  }

  @override
  String get swapTimeUp => 'Aguardando a estação…';

  @override
  String get swapCancel => 'Cancelar troca';

  @override
  String get swapCancelConfirmTitle => 'Cancelar a troca?';

  @override
  String get swapCancelConfirmText =>
      'A vaga será fechada. Se você já colocou a bateria, a estação libera uma carregada mesmo assim.';

  @override
  String get swapCancelKeep => 'Continuar troca';

  @override
  String get swapCanceledTitle => 'Troca cancelada';

  @override
  String get swapFailedTitle => 'Troca não concluída';

  @override
  String get swapEndCanceledByCustomer =>
      'Você cancelou a troca. Nenhuma bateria foi trocada.';

  @override
  String get swapEndSlotClosed =>
      'A vaga fechou sem a bateria. Tente de novo quando quiser.';

  @override
  String get swapEndStationTimeout =>
      'A estação não respondeu a tempo. Tente de novo ou use outra estação.';

  @override
  String get swapEndReturnTimeout => 'O tempo para devolver a bateria acabou.';

  @override
  String get swapEndReleaseTimeout =>
      'A estação recebeu sua bateria, mas não liberou a carregada. Já avisamos a equipe; fale com o suporte se precisar.';

  @override
  String get swapEndNoBatteryAfterReturn =>
      'Sua bateria foi recebida, mas não havia bateria carregada para liberar. Nossa equipe já foi avisada; fale com o suporte.';

  @override
  String get swapEndSerialMismatch =>
      'Não conseguimos confirmar a bateria da estação. Fale com o suporte.';

  @override
  String get swapEndGeneric => 'A troca não foi concluída. Tente de novo.';

  @override
  String get swapLateReturnNote =>
      'Se você já colocou a bateria na vaga, a estação ainda libera uma carregada. Esta tela atualiza sozinha.';

  @override
  String get swapBackToRide => 'Voltar à corrida';

  @override
  String swapCountdownSemantics(String time) {
    return 'Tempo restante: $time';
  }

  @override
  String get swapEndReturnAfterClose =>
      'Sua bateria foi recebida depois que a troca foi encerrada. Nossa equipe de operação já foi avisada; fale com o suporte se precisar.';

  @override
  String get swapEndRentalForceEnded =>
      'O aluguel foi encerrado pela equipe Volti, então a troca foi cancelada.';

  @override
  String swapScanStation(String name) {
    return 'Estação: $name';
  }

  @override
  String get returnSwapOpenAction => 'Continuar troca';

  @override
  String get termsOfUse => 'Termos de uso';

  @override
  String get privacyPolicy => 'Política de privacidade';

  @override
  String get fixCpf => 'Corrigir CPF';

  @override
  String get cpfAlreadyUsed => 'Este CPF já está cadastrado em outra conta.';

  @override
  String dayChipEnded(String label) {
    return '$label · Encerrado';
  }

  @override
  String dayChipUnavailable(String label) {
    return '$label · Indisponível';
  }

  @override
  String get accountUnread => 'Conta, mensagens novas do suporte';

  @override
  String get sheetExpand => 'Expandir';

  @override
  String get sheetCollapse => 'Recolher';

  @override
  String get sheetHandleHint => 'Arraste para cima ou para baixo';

  @override
  String get depotHoursTitle => 'Horários';

  @override
  String get depotAddressTitle => 'Endereço';

  @override
  String weekdayLong(String weekday) {
    String _temp0 = intl.Intl.selectLogic(weekday, {
      '0': 'Domingo',
      '1': 'Segunda',
      '2': 'Terça',
      '3': 'Quarta',
      '4': 'Quinta',
      '5': 'Sexta',
      '6': 'Sábado',
      'other': '',
    });
    return '$_temp0';
  }

  @override
  String depotHoursRange(String opens, String closes) {
    return '$opens às $closes';
  }

  @override
  String get depotHoursTodayTag => 'hoje';

  @override
  String depotHoursRowSemantics(String day, String hours) {
    return '$day: $hours';
  }

  @override
  String depotDirectionsSemantics(String name) {
    return 'Como chegar ao $name';
  }

  @override
  String get deleteAccountBlockedTitle => 'Não dá para excluir a conta agora';

  @override
  String get batteryUnknownSemantics => 'bateria desconhecida';

  @override
  String get batteryUnknownValue => 'Desconhecida';

  @override
  String vehicleMarkerSemantics(int pct) {
    return 'Sua moto, bateria $pct por cento';
  }

  @override
  String get vehicleMarkerUnknownSemantics => 'Sua moto, bateria desconhecida';

  @override
  String get swapDoneTitleNoPct => 'Bateria trocada';

  @override
  String get ridePausing => 'Travando… mantenha a moto parada';

  @override
  String get pausingBadge => 'Travando…';

  @override
  String get rideEnding => 'Encerrando… aguardando a trava';

  @override
  String get endingBadge => 'Encerrando…';

  @override
  String get rideOpenEnding => 'Ver encerramento';

  @override
  String get pauseRevertedTitle => 'A moto não travou';

  @override
  String get pauseRevertedText =>
      'A corrida continua. Pare a moto e toque em Travar moto de novo.';

  @override
  String get endRevertedTitle => 'O encerramento não foi concluído';

  @override
  String get endRevertedText =>
      'A moto não travou e a corrida continua. Pare e peça o encerramento de novo.';

  @override
  String get lateLockTitle => 'Moto travada';

  @override
  String get lateLockText => 'Para seguir, toque em Destravar.';

  @override
  String get gpsStaleTitle => 'Sem sinal de GPS da moto';

  @override
  String get gpsStaleText => 'Velocidade e posição podem estar desatualizadas.';

  @override
  String zoneAdvisoryTitle(int limit) {
    return 'Limite recomendado: $limit km/h';
  }

  @override
  String get zoneAdvisoryTitleNoLimit =>
      'Área com limite de velocidade reduzido';

  @override
  String get speedUnitOnly => 'km/h';

  @override
  String speedSemanticsNoLimit(int speed) {
    return 'Velocidade $speed quilômetros por hora';
  }

  @override
  String get speedSemanticsUnknown => 'Velocidade desconhecida';

  @override
  String waitingLockElapsed(int seconds) {
    return 'Aguardando há $seconds s';
  }

  @override
  String get waitingLockGpsHint =>
      'Ainda sem confirmação. Em local coberto o GPS não confirma a parada: leve a moto para um lugar aberto e mantenha-a parada.';

  @override
  String get waitingLockNoGps =>
      'Sem GPS a moto não trava. Leve-a para um lugar aberto, com céu visível, e mantenha-a parada.';

  @override
  String get returnNoGps =>
      'Ela só trava quando o GPS confirma que está parada. Leve a moto para um lugar aberto, com céu visível, antes de encerrar.';

  @override
  String get endRevertedNoGps =>
      'A moto não travou porque está sem sinal de GPS. Leve-a para um lugar aberto, com céu visível, e encerre de novo. Se não der, fale com o suporte.';

  @override
  String get waitingLockGpsSleep =>
      'O GPS da moto está desligado porque a ignição está desligada. Ligue a ignição e deixe a moto parada para a trava confirmar.';

  @override
  String get returnGpsSleep =>
      'O GPS da moto está desligado porque a ignição está desligada. Ligue a ignição e deixe a moto parada para a trava confirmar.';

  @override
  String get endRevertedGpsSleep =>
      'A moto não travou porque o GPS dela está desligado com a ignição desligada. Ligue a ignição, deixe a moto parada e encerre de novo. Se não der, fale com o suporte.';

  @override
  String get pausingGpsSleep =>
      'O GPS da moto está desligado porque a ignição está desligada. Ligue a ignição e deixe a moto parada para a trava confirmar.';

  @override
  String get pauseRevertedGpsSleep =>
      'A moto não travou porque o GPS dela está desligado com a ignição desligada. Ligue a ignição, deixe a moto parada e toque em Travar moto de novo.';

  @override
  String get retryEnd => 'Tentar encerrar de novo';

  @override
  String get errorTimeout =>
      'A resposta demorou mais que o esperado. Confira em instantes.';
}
