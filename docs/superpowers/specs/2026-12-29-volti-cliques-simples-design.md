# Cliques simples no dia a dia (app do cliente e painel) · 2026-12-29

**Pedido do dono:** menos cliques no dia a dia, no app e no painel; algo fácil de entender para o controlador.
**Aprovado:** caminho A (simplificar as telas atuais). Sem mudança de contrato, de regra de trava ou de permissões.

## Caminhos considerados
- **A. Simplificar as telas atuais (escolhido):** ninguém reaprende o sistema; entrega por partes.
- **B. Tela inicial "Hoje"** só com o que precisa de ação: melhor com muitas motos, mas é mais uma tela para aprender.

## Painel
1. **Ficha da moto:** no topo, estado, trava, bateria, sinal, endereço e cliente; logo abaixo **Bloquear** e **Desbloquear** (grandes), Ver trajeto, Receber no galpão e o recolhimento. Buzina, limite, modo roubada, encerrar à força, histórico e editar ficam em **Mais ações**. Modelo, GPS, coordenadas, revisão, bateria, firmware, chip, console e auditoria ficam em **Detalhes técnicos**. Aviso de modo roubada ligado e de posição velha ficam sempre à vista.
2. **Motivos prontos:** um clique preenche o motivo (continua obrigatório, editável e na auditoria).
3. **Alertas:** **Bloquear** na linha, só para quem envia comandos e só nos alertas de segurança (movimento sem aluguel, violação, fora da área, zona proibida); pede o motivo e abre a ficha para acompanhar a confirmação. **Eu resolvo** assume o alerta em um clique; passar para outra pessoa continua disponível.
4. **Menu em três grupos:** Dia a dia, Cadastros, Administração. A tela inicial de cada perfil não muda.
5. O rodapé do menu deixa de dizer "2FA" (o 2FA do painel está desligado desde 2026-12-21).

## App do cliente
1. **"Pausar" vira "Travar moto"**, par do "Destravar" que já existe. O estado "pausada" vira "travada" nos textos do cliente.
2. **Corrida:** Travar e Devolver em destaque; trocar bateria, reportar problema e compartilhar trajeto em **Mais opções**. SOS sempre visível.
3. **Devolver:** sem mudança. A pergunta "Encerrar corrida?" só aparece quando o app não sabe se a moto está num ponto verde, e protege o cliente.

## Fora do escopo
Regra de só travar parada, 2FA, preços, fluxo de retirada no galpão, app do operador.
