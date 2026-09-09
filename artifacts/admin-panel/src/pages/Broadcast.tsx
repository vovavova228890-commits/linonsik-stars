import React, { useState } from "react";
import { useSendBroadcast } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { Radio, Send, Loader2, CheckCircle2, XCircle } from "lucide-react";

export default function Broadcast() {
  const [message, setMessage] = useState("");
  const sendBroadcast = useSendBroadcast();

  const handleSend = () => {
    if (!message.trim()) {
      toast.error("Повідомлення не може бути порожнім");
      return;
    }

    if (!confirm("Ви впевнені, що хочете надіслати це повідомлення всім користувачам?")) {
      return;
    }

    sendBroadcast.mutate({ data: { message } }, {
      onSuccess: (result) => {
        toast.success(`Розсилку завершено. Надіслано: ${result.sent}, Помилок: ${result.failed}`);
        setMessage("");
      },
      onError: () => {
        toast.error("Виникла помилка під час розсилки");
      }
    });
  };

  return (
    <div className="space-y-8 pb-10 max-w-3xl mx-auto">
      <div>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">Розсилка</h1>
        <p className="text-muted-foreground mt-2 font-medium text-base sm:text-lg">Надіслати повідомлення всім користувачам бота.</p>
      </div>

      <Card className="border-none shadow-xl shadow-primary/5 bg-card/80 backdrop-blur-xl overflow-hidden relative">
        <div className="absolute top-0 right-0 p-8 opacity-[0.03] pointer-events-none">
          <Radio className="h-64 w-64 text-primary" />
        </div>
        
        <CardHeader className="bg-primary/5 border-b border-border/50 pb-6 relative z-10">
          <CardTitle className="flex items-center gap-3 text-2xl">
            <div className="p-2.5 bg-primary rounded-xl text-primary-foreground shadow-lg shadow-primary/30">
              <Radio className="h-6 w-6" />
            </div>
            Створити повідомлення
          </CardTitle>
          <CardDescription className="text-sm mt-3 text-muted-foreground max-w-xl leading-relaxed">
            Це повідомлення отримають всі користувачі бота, які не заблокували його. 
            Підтримується стандартна розмітка Telegram (Markdown/HTML залежно від налаштувань бота).
          </CardDescription>
        </CardHeader>
        <CardContent className="p-6 sm:p-8 space-y-6 relative z-10">
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                Текст розсилки
              </label>
              <span className="text-xs font-mono font-bold text-muted-foreground/50">
                {message.length} символів
              </span>
            </div>
            <Textarea 
              placeholder="Введіть текст повідомлення..."
              className="min-h-[250px] text-base font-sans leading-relaxed resize-y shadow-inner bg-background border-border focus-visible:ring-primary focus-visible:border-primary p-4 rounded-xl"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
            />
          </div>
          
          <div className="flex justify-end pt-4 border-t border-border/50">
            <Button 
              size="lg" 
              onClick={handleSend} 
              disabled={!message.trim() || sendBroadcast.isPending}
              className="w-full sm:w-auto h-14 px-8 font-extrabold text-base shadow-xl shadow-primary/20 transition-all hover:scale-[1.02]"
            >
              {sendBroadcast.isPending ? (
                <div className="flex items-center gap-3">
                  <Loader2 className="h-5 w-5 animate-spin" />
                  <span>Надсилання...</span>
                </div>
              ) : (
                <div className="flex items-center gap-3">
                  <Send className="h-5 w-5" />
                  <span>Відправити всім</span>
                </div>
              )}
            </Button>
          </div>
        </CardContent>
      </Card>
      
      {sendBroadcast.isSuccess && sendBroadcast.data && (
        <div className="animate-slide-up bg-background border border-success/30 shadow-lg shadow-success/10 rounded-2xl overflow-hidden relative">
          <div className="absolute inset-0 bg-success/5" />
          <div className="p-6 relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-full bg-success/20 text-success flex items-center justify-center shrink-0">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <div>
                <h4 className="font-bold text-success">Розсилку завершено</h4>
                <p className="text-sm font-medium text-success/80">Остання операція виконана успішно</p>
              </div>
            </div>
            <div className="flex items-center gap-4 bg-background/60 rounded-xl px-4 py-2 border border-success/10 w-full sm:w-auto">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 text-success" />
                <span className="text-sm font-bold text-foreground">Успішно: <span className="text-success">{sendBroadcast.data.sent}</span></span>
              </div>
              <div className="w-px h-6 bg-border" />
              <div className="flex items-center gap-2">
                <XCircle className="h-4 w-4 text-destructive" />
                <span className="text-sm font-bold text-foreground">Помилок: <span className="text-destructive">{sendBroadcast.data.failed}</span></span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
