# Info: (20261217 - Luphia) Caloud 的對外服務：同一個網址底下，一般請求轉給 Next.js，
# /connection/websocket 轉給 Centrifugo（聊天室推播）。前端在正式環境本來就是連同源的這條路徑
# （src/lib/chatroom.ts 的 getChatroomWsUrl），自架時由 dockerfiles/gateway 的 nginx 負責同一件事。
FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/nginx.conf
EXPOSE 80
