import React, { useState } from "react";
import { useSendBroadcast } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Radio, Send, Loader2, CheckCircle2, XCircle } from "lucide-react";
import { currentBotLabel } from "@/lib/bot-context";

export default function Broadcast() {
  const [message, setMessage] = useState("");
  const sendBroadcast = useSendBroadcast();

  const handleSend = () => {
    if (!message.trim()) {
      toast.error("Сообщение не может быть пустым");
      return;
    }

    if (!confirm(`Вы уверены, что хотите отправить это сообщение всем пользователям ${currentBotLabel()}?`)) {
      return;
    }

    sendBroadcast.mutate({ data: { message } }, {
      onSuccess: (result) => {
        toast.success(`Рассылка завершена. Успешно: ${result.sent}, Ошибок: ${result.failed}`);
        setMessage("");
      },
      onError: () => {
        toast.error("Произошла ошибка во время рассылки");
      }
    });
  };

  return (
    <div className="space-y-10 max-w-3xl mx-auto">
      <div className="space-y-2">
        <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white">Рассылка</h1>
        <p className="text-muted-foreground font-medium text-sm sm:text-base tracking-wide">Массовое сообщение клиентам бота.</p>
      </div>

      <div className="glass-panel rounded-2xl overflow-hidden relative">
        <div className="absolute top-0 right-0 p-8 opacity-[0.02] pointer-events-none">
          <Radio className="h-64 w-64 text-white" />
        </div>
        
        <div className="border-b border-white/[0.06] p-6 relative z-10 flex items-center gap-4">
          <div className="p-2.5 bg-primary/10 rounded-xl text-primary border border-primary/20">
            <Radio className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-white">Новое сообщение</h2>
            <p className="text-xs text-muted-foreground mt-0.5">Поддерживается стандартная разметка Telegram.</p>
          </div>
        </div>
        
        <div className="p-6 sm:p-8 space-y-6 relative z-10">
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <label className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">
                Текст
              </label>
              <span className="text-[10px] font-mono text-muted-foreground">
                {message.length} символов
              </span>
            </div>
            <Textarea 
              placeholder="Введите текст сообщения..."
              className="min-h-[250px] text-sm bg-black/40 border-white/10 focus-visible:ring-primary text-white rounded-xl p-4 leading-relaxed resize-y"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </div>
          
          <div className="flex justify-end pt-4">
            <Button 
              size="lg" 
              onClick={handleSend} 
              disabled={!message.trim() || sendBroadcast.isPending}
              className="w-full sm:w-auto h-12 px-8 font-bold bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {sendBroadcast.isPending ? (
                <div className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Отправка...</span>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Send className="h-4 w-4" />
                  <span>Отправить всем</span>
                </div>
              )}
            </Button>
          </div>
        </div>
      </div>
      
      {sendBroadcast.isSuccess && sendBroadcast.data && (
        <div className="animate-slide-up glass-panel border-success/20 rounded-2xl overflow-hidden relative">
          <div className="absolute inset-0 bg-success/5" />
          <div className="p-6 relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="h-10 w-10 rounded-full bg-success/10 text-success flex items-center justify-center border border-success/20">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <h4 className="font-bold text-success text-sm">Рассылка завершена</h4>
                <p className="text-xs text-success/70 mt-0.5">Операция выполнена</p>
              </div>
            </div>
            <div className="flex items-center gap-4 bg-black/40 rounded-xl px-4 py-2 border border-white/10 w-full sm:w-auto">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                <span className="text-xs font-bold text-white">Успешно: <span className="text-success font-mono">{sendBroadcast.data.sent}</span></span>
              </div>
              <div className="w-px h-4 bg-white/10" />
              <div className="flex items-center gap-2">
                <XCircle className="h-3.5 w-3.5 text-destructive" />
                <span className="text-xs font-bold text-white">Ошибок: <span className="text-destructive font-mono">{sendBroadcast.data.failed}</span></span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}