# Amigo do ACS Mobile

Primeiro app nativo do Amigo do ACS, separado do PWA e preparado para Expo Go.

## Estado atual

- Expo SDK 54, React Native 0.81 e Expo Router 6.
- Abas nativas **Painel** e **Cidadãos**.
- Armazenamento local com AsyncStorage.
- Filtro de microárea persistido no aparelho.
- Busca local por nome, CPF, CNS e endereço.
- Detalhes expansíveis do cidadão.
- Tipos, métricas, recência dinâmica, gestação pela DUM e regras de prioridade espelhados do PWA em `shared/`.
- A importação CSV mobile ainda será implementada na próxima etapa; até lá, a base vazia é exibida sem números fictícios.

## Testar no Expo Go

```bash
npm install
npx expo start --tunnel
```

Escaneie o QR code com o Expo Go no Android ou com a câmera no iPhone. O projeto também pode ser aberto no navegador com `npx expo start --web`.
