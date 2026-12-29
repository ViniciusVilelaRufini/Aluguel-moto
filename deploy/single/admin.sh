#!/usr/bin/env bash
# Documento SSM "volti-dev-admin":
#   admin.sh publish-panel            build do painel (apps/admin, export estático) na instância e publicação no S3 + CloudFront
#   admin.sh create-customer <email>  cria um cliente de teste no pool de clientes (o dev não tem auto-cadastro)
# O SSM valida action/email (allowedValues/allowedPattern) antes de rodar; o e-mail é conferido de novo aqui.
set -euo pipefail
source "${VOLTI_INSTANCE_ENV:-/etc/volti/instance.env}"
export AWS_DEFAULT_REGION="$VOLTI_REGION"
cd "$VOLTI_REPO_DIR"
action="${1:-publish-panel}"
email="${2:--}"

bash deploy/single/render-env.sh >/dev/null
# O build do painel roda código de terceiros (pnpm install): garante a regra que deixa os containers sem IMDS (Run-2).
bash deploy/single/imds-guard.sh >/dev/null
# Lê só as chaves necessárias (sem `source` do .env).
ENV_FILE="${VOLTI_ENV_FILE:-/opt/volti/.env}"
envval() { grep -m1 "^$1=" "$ENV_FILE" | cut -d= -f2-; }
# O que o build do painel precisa (pnpm install --filter admin... e next build): a raiz do workspace, o tsconfig base que
# apps/admin/tsconfig.json estende, o painel e as dependências workspace:* dele (packages/contracts). O teste
# infra/test/single-profile-imds.test.ts deriva a lista de apps/admin/package.json e falha se faltar algo.
PANEL_PATHS=(package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json apps/admin packages/contracts)
PANEL_TMP="${VOLTI_PANEL_TMP:-/var/tmp}"

case "$action" in
  publish-panel)
    host="$(envval PUBLIC_HOST)"
    origin="$(envval ADMIN_ORIGIN)"
    # O build roda código de terceiros como root (pnpm install): nunca monta o repositório, de onde o root do host executa
    # update.sh, dns.sh e este script (e cujo .git/config o git do host lê). Só uma cópia descartável do HEAD (git archive,
    # sem .git, só os PANEL_PATHS), apagada no fim. Em disco (/var/tmp), não no /tmp: no AL2023 o /tmp é tmpfs (RAM) e a
    # cópia + node_modules + .next encheria a memória da t4g.small (2 GB) e derrubaria a API.
    mkdir -p "$PANEL_TMP"
    work="$(mktemp -d -p "$PANEL_TMP" volti-panel.XXXXXX)"
    trap 'rm -rf "$work"' EXIT
    git -C "$VOLTI_REPO_DIR" archive HEAD -- "${PANEL_PATHS[@]}" | tar -x -C "$work"
    # Rede bridge padrão (sem o IP da API: sem IMDS), sem NET_RAW e sem credencial da AWS no ambiente; o sync para o S3 e a
    # invalidação rodam depois, no host.
    docker run --rm --cap-drop NET_RAW -v "$work":/repo -w /repo \
      -e NEXT_PUBLIC_API_BASE_URL="https://$host" \
      -e NEXT_PUBLIC_AUTH_MODE=cognito \
      -e NEXT_PUBLIC_COGNITO_DOMAIN="$(envval ADMIN_COGNITO_DOMAIN)" \
      -e NEXT_PUBLIC_COGNITO_USER_POOL_ID="$(envval COGNITO_STAFF_POOL_ID)" \
      -e NEXT_PUBLIC_COGNITO_CLIENT_ID="$(envval COGNITO_STAFF_CLIENT_ID)" \
      -e NEXT_PUBLIC_COGNITO_REDIRECT_URI="$origin/auth/callback/" \
      node:24-alpine sh -c 'corepack enable && corepack prepare pnpm@9.15.9 --activate && pnpm install --frozen-lockfile --filter admin... && pnpm --filter admin build'
    # Em duas fases: os arquivos de _next/static (nome com hash) sobem primeiro e os antigos ficam, para quem está com a
    # versão anterior aberta não cair em ChunkLoadError (tela branca); depois o HTML e o resto, com --delete fora do static.
    # HTML com no-cache: o navegador confere a versão a cada visita. Sem isso ele guardava a tela antiga por horas depois de publicar.
    aws s3 sync "$work/apps/admin/out/_next/static" "s3://$(envval ADMIN_BUCKET)/_next/static"
    aws s3 sync "$work/apps/admin/out" "s3://$(envval ADMIN_BUCKET)" --delete --exclude '_next/static/*' --cache-control no-cache
    aws cloudfront create-invalidation --distribution-id "$(envval ADMIN_DISTRIBUTION_ID)" --paths '/*' >/dev/null
    echo "painel publicado em $origin (API https://$host)"
    ;;
  create-customer)
    if [[ ! "$email" =~ ^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,180}\.[A-Za-z]{2,24}$ ]]; then
      echo "e-mail inválido" >&2
      exit 2
    fi
    pool="$(envval COGNITO_CUSTOMER_POOL_ID)"
    if [ "$(envval CUSTOMER_LOGIN)" = "email-otp" ]; then
      # Pool com OTP por e-mail (SES): sem convite; senha permanente aleatória que ninguém conhece (conta CONFIRMED), o
      # login é pelo código enviado ao e-mail.
      aws cognito-idp admin-create-user --user-pool-id "$pool" --username "$email" \
        --user-attributes Name=email,Value="$email" Name=email_verified,Value=true --message-action SUPPRESS >/dev/null
      aws cognito-idp admin-set-user-password --user-pool-id "$pool" --username "$email" \
        --password "Vt-$(openssl rand -hex 24)-A9" --permanent >/dev/null
      echo "cliente de teste criado (login por código no e-mail)"
    else
      # Pool só com senha (sem SES): o Cognito envia o convite com a senha temporária pelo e-mail padrão dele (sem SNS);
      # no primeiro login o app recebe o desafio NEW_PASSWORD_REQUIRED.
      aws cognito-idp admin-create-user --user-pool-id "$pool" --username "$email" \
        --user-attributes Name=email,Value="$email" Name=email_verified,Value=true --desired-delivery-mediums EMAIL >/dev/null
      echo "cliente de teste criado (senha temporária enviada por e-mail pelo Cognito)"
    fi
    ;;
  *)
    echo "ação inválida: $action" >&2
    exit 2
    ;;
esac
