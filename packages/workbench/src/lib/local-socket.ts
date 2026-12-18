// 本地服务推送通道。WebSocket 不占浏览器对同一地址的 6 个普通连接，多开页面时不会堵住其他请求。
// 断开后 3 秒重连，与原 EventSource 的默认重连间隔一致。
export function openLocalSocket(path: string, onMessage: (type: string, data: any) => void, onClose: () => void) {
    let socket: WebSocket;
    let timer: ReturnType<typeof setTimeout>;
    let closed = false;
    const connect = () => {
        if (closed) return;
        // Match the page security context so HTTPS deployments do not trigger
        // mixed-content blocking when subscribing to local change events.
        const protocol = location.protocol === "https:" ? "wss:" : "ws:";
        socket = new WebSocket(`${protocol}//${location.host}${path}`);
        socket.onmessage = (event) => {
            if (typeof event.data !== "string") return;
            try {
                const message = JSON.parse(event.data) as unknown;
                if (message && typeof message === "object" && "type" in message && typeof message.type === "string") {
                    onMessage(message.type, "data" in message ? message.data : undefined);
                }
            } catch {
                // Ignore malformed frames and keep the push channel alive.
            }
        };
        socket.onclose = () => {
            if (closed) return;
            onClose();
            clearTimeout(timer);
            timer = setTimeout(connect, 3000);
        };
    };
    connect();
    return () => {
        closed = true;
        clearTimeout(timer);
        socket.onmessage = null;
        socket.onclose = null;
        socket.close();
    };
}
