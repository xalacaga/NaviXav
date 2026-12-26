# NaviXav 2.6.0

Publicado em 2026-12-26.

## Novidades

- Contrato de licença PMDG: o NaviXav mostra agora o contrato fornecido com o seu avião PMDG e só mostra o CDU PMDG na ficha MCDU depois da sua aceitação, que pode ser retirada nas definições.

## Correções

- O módulo Escala mostra agora o avião realmente carregado no MSFS, mesmo que o plano de voo do SimBrief tenha sido preparado para outro tipo.
- A ficha MCDU apresenta agora o sistema do avião realmente carregado no MSFS, CDU Boeing incluído, em vez do tipo do plano de voo do SimBrief, e acompanha uma troca de avião.
- O alerta «Ajuste padrão não selecionado» deixa de disparar em aviões como o PMDG 737 cujo altímetro está em STD 1013 hPa sem comunicar o modo STD ao MSFS.
- METAR em direto: com esta definição, as pistas em uso passam a ser escolhidas pela observação atual e não pela do plano de voo SimBrief, mais antiga.
- Quando um METAR não indica o vento (/////KT), o vento da tendência TEMPO ou BECMG deixa de ser tomado pelo vento atual.
- Segurança: um site aberto no seu navegador deixa de poder enviar comandos ao NaviXav ou ler as suas definições.
- Um único valor inválido no ficheiro de definições deixa de repor todas as definições, incluindo a conta SimBrief; um ficheiro danificado é posto de lado em vez de ser substituído.
- O NaviXav deixa de escrever na sua base de navegação a cada três segundos enquanto está em execução.
- Acesso por telefone e tablet: os dispositivos da rede local só podem usar uma lista precisa de funções; tudo o resto fica reservado ao PC.
- Tráfego injetado: os aviões em rolagem avançam agora de forma contínua entre dois relatórios de posição, em vez de pararem e depois saltarem.
- Mapa: os aviões em rolagem avançam agora de forma contínua entre dois relatórios de posição, em vez de ficarem parados e depois saltarem, e os do VATSIM deixam de derivar para além da posição publicada.
- Guia de utilização: as definições de turbulência, até agora ausentes, passam a estar descritas.

O instalador é verificado através da sua soma de verificação SHA-256 antes de qualquer atualização automática.
