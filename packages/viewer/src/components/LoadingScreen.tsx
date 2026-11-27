import { AutoAwesome } from '@mui/icons-material';
import { Backdrop, Box, CircularProgress, Portal, Typography } from '@mui/material';
import { useEffect, useState } from 'react';

export interface LoadingScreenProps {
  open: boolean;
  message?: string;
  subMessage?: string;
  showAIIcon?: boolean;
  showLogo?: boolean;
  progress?: number;
  waitingMessages?: string[];
}

export function LoadingScreen({
  open,
  message = 'Loading...',
  subMessage,
  showAIIcon = false,
  showLogo = false,
  progress,
  waitingMessages = [],
}: LoadingScreenProps) {
  const [waitingMessageIndex, setWaitingMessageIndex] = useState(-1);

  useEffect(() => {
    if (!open) {
      setWaitingMessageIndex(-1);
      return;
    }

    let intervalId: NodeJS.Timeout;

    const timeoutId = setTimeout(() => {
      setWaitingMessageIndex(0);
      intervalId = setInterval(() => {
        setWaitingMessageIndex((prev) => (prev + 1) % waitingMessages.length);
      }, 5000); // Change message every 5 seconds after the initial 15 seconds
    }, 15000);

    return () => {
      clearTimeout(timeoutId);
      if (intervalId) clearInterval(intervalId);
    };
  }, [open, waitingMessages.length]);

  const displaySubMessage =
    waitingMessageIndex >= 0 ? waitingMessages[waitingMessageIndex] : subMessage;

  return (
    <Portal>
      <Backdrop
        sx={{
          color: 'text.primary',
          zIndex: (theme) => theme.zIndex.drawer + 9999,
          backgroundColor: (theme) => (theme.palette.mode === 'dark' ? '#0f172a' : '#ffffff'),
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 3,
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          width: '100vw',
          height: '100vh',
          backdropFilter: 'blur(12px)',
          opacity: '1 !important', // Force solid background
        }}
        open={open}
      >
        <Box
          sx={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 4,
            animation: 'fadeIn 0.3s ease-out',
          }}
        >
          {showLogo && (
            <Box
              sx={{
                animation: 'bounce 2s infinite ease-in-out',
                width: 72,
                height: 72,
                borderRadius: '24%',
                background: 'linear-gradient(135deg, #45b876 0%, #2e934a 100%)',
                boxShadow: '0 2px 6px rgba(46, 147, 74, 0.3)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                p: 0,
              }}
            >
              <Box component="svg" viewBox="0 0 1024 1024" sx={{ width: '100%', height: '100%' }}>
                <path
                  d="M 725.00 816.60 C718.73,818.42 711.42,818.49 515.50,818.60 C403.85,818.66 311.15,818.52 309.50,818.29 C278.23,813.91 249.37,790.44 237.18,759.50 C227.43,734.75 227.40,706.05 237.10,680.90 C240.77,671.39 245.52,663.36 277.57,612.50 C281.04,607.00 285.85,599.35 288.26,595.50 C290.67,591.65 296.04,583.10 300.19,576.50 C304.34,569.90 310.53,560.00 313.95,554.50 C327.24,533.08 333.35,523.30 336.46,518.50 C343.24,507.99 347.01,502.07 355.21,489.00 C359.88,481.58 369.68,466.05 377.00,454.50 C384.32,442.95 392.07,430.58 394.23,427.00 C396.38,423.42 399.88,417.80 401.99,414.50 C410.58,401.10 417.85,388.17 419.99,382.50 C424.64,370.14 425.00,365.42 424.98,316.50 C424.96,274.11 424.81,270.18 423.13,266.48 C421.36,262.58 420.30,261.42 411.28,253.52 C402.16,245.53 399.12,230.62 404.45,220.09 C407.42,214.24 414.92,207.39 419.88,206.02 C422.19,205.38 456.31,205.02 514.00,205.03 C520.35,205.03 526.27,205.03 531.80,205.03 C599.75,205.02 608.19,205.01 613.09,209.17 C614.19,210.10 615.11,211.24 616.47,212.63 C622.07,218.32 624.33,224.09 624.28,232.55 C624.22,242.15 621.26,247.84 612.11,255.97 C607.98,259.64 604.20,264.06 602.82,266.83 L 600.50 271.50 L 600.50 317.50 C600.50,362.47 600.55,363.69 602.81,372.00 C604.09,376.67 606.33,383.20 607.80,386.50 C610.03,391.52 620.21,408.71 629.41,423.00 C630.66,424.92 635.19,432.12 639.49,439.00 C643.79,445.88 649.87,455.55 653.00,460.50 C656.14,465.45 662.21,475.12 666.51,482.00 C688.88,517.83 711.85,554.46 716.67,562.00 C719.66,566.67 726.19,577.03 731.18,585.00 C736.17,592.97 746.16,608.86 753.37,620.30 C782.49,666.45 785.34,671.37 789.73,682.99 C798.39,705.93 798.26,736.34 789.42,758.69 C777.89,787.82 755.87,807.62 725.00,816.60 ZM 315.50 784.36 C316.60,784.59 406.60,784.72 515.50,784.64 L 713.50 784.50 L 720.00 782.17 C737.10,776.03 748.09,766.49 755.95,751.00 C760.59,741.84 763.00,731.66 762.99,721.30 C762.98,703.96 759.24,693.35 745.62,672.00 C740.53,664.03 731.67,649.98 725.93,640.79 C720.19,631.59 713.25,620.53 710.50,616.21 C707.75,611.89 701.03,601.19 695.56,592.43 C690.09,583.67 682.63,571.78 678.97,566.00 C675.31,560.22 670.41,552.35 668.08,548.50 C665.75,544.65 661.10,537.22 657.76,532.00 C654.41,526.78 648.44,517.33 644.50,511.00 C630.33,488.29 623.48,477.40 619.52,471.29 C617.31,467.87 613.92,462.51 612.00,459.37 C605.57,448.90 592.21,427.59 586.70,419.00 C575.97,402.29 570.96,389.72 568.48,373.25 C566.71,361.51 566.36,274.71 568.03,264.00 C569.20,256.52 572.03,249.29 576.09,243.38 C577.65,241.11 578.64,238.97 578.29,238.63 C577.18,237.51 448.00,237.90 448.00,239.02 C448.00,239.57 449.57,242.40 451.49,245.29 C453.65,248.54 455.77,253.68 457.06,258.77 C459.07,266.71 459.13,268.85 458.70,319.25 C458.41,354.43 457.87,373.30 457.07,377.00 C453.24,394.65 449.81,402.35 436.20,423.94 C427.60,437.59 425.80,440.46 414.11,459.23 C410.59,464.88 405.19,473.43 402.11,478.24 C399.02,483.05 395.34,488.90 393.92,491.24 C392.50,493.58 385.94,504.05 379.34,514.50 C360.88,543.74 355.05,553.03 348.00,564.42 C344.42,570.20 333.89,586.98 324.60,601.71 C315.30,616.45 306.08,631.12 304.10,634.33 C302.12,637.53 298.53,643.16 296.13,646.83 C293.72,650.50 289.04,658.00 285.72,663.50 C282.40,669.00 277.76,676.43 275.41,680.01 C266.54,693.52 263.60,703.71 263.59,721.00 C263.58,731.44 263.97,734.65 265.91,740.50 C269.66,751.74 273.99,758.99 281.50,766.56 C290.68,775.81 301.20,781.32 315.50,784.36 ZM 716.00 757.89 L 710.50 760.50 L 515.50 760.65 C408.25,760.73 318.63,760.42 316.34,759.97 C306.35,757.97 295.75,749.20 291.37,739.30 C288.28,732.31 286.92,721.10 288.07,711.97 C289.00,704.57 293.25,694.96 300.00,685.00 C302.05,681.97 306.73,674.55 310.40,668.50 C314.06,662.45 319.41,653.78 322.28,649.22 C325.15,644.67 333.22,631.85 340.20,620.72 C347.19,609.60 361.69,586.55 372.41,569.50 C383.14,552.45 393.82,535.24 396.14,531.25 L 400.36 524.00 L 512.00 524.00 L 512.00 465.45 C512.00,402.79 512.01,402.67 516.94,400.03 C519.42,398.70 525.58,398.70 528.06,400.03 C529.12,400.60 532.07,405.35 534.62,410.59 C538.99,419.56 549.30,433.82 553.76,437.04 C559.62,441.27 579.30,458.55 584.62,464.14 C593.88,473.85 601.31,486.75 605.58,500.50 C608.29,509.27 608.30,534.99 605.58,543.50 C602.30,553.80 597.58,561.89 592.04,566.71 C587.84,570.38 587.44,569.72 588.13,560.25 C589.86,536.57 583.34,518.85 567.53,504.29 C557.19,494.76 541.59,487.13 532.25,487.02 L 530.00 487.00 L 530.00 546.00 C530.00,578.45 529.81,605.00 529.57,605.00 C529.33,605.00 525.17,603.02 520.32,600.61 C509.13,595.04 502.97,593.59 490.50,593.58 C472.08,593.57 453.56,600.10 438.82,611.81 C421.77,625.36 413.00,641.81 413.00,660.24 C413.00,676.45 420.13,688.90 435.00,698.68 C449.32,708.09 468.08,710.52 487.51,705.47 C505.54,700.79 519.70,692.49 531.89,679.46 C538.70,672.18 542.77,664.91 545.90,654.46 C547.89,647.78 547.99,645.01 548.24,586.00 L 548.50 524.50 L 555.99 524.20 C566.97,523.76 567.39,523.98 571.46,532.26 C576.56,542.62 578.23,551.81 577.83,567.35 L 577.50 580.20 L 581.82 579.72 C587.86,579.04 597.93,573.66 604.78,567.46 C609.23,563.43 611.47,560.32 614.37,554.15 C617.86,546.71 620.88,534.62 620.97,527.72 C621.01,523.75 623.79,523.01 626.41,526.27 C627.56,527.70 631.88,534.33 636.00,540.99 C640.12,547.66 646.42,557.74 650.00,563.40 C653.58,569.06 657.62,575.55 659.00,577.83 C660.38,580.10 666.10,589.28 671.71,598.23 C677.33,607.18 682.77,615.85 683.79,617.50 C689.45,626.58 696.87,638.29 700.58,644.00 C717.31,669.73 734.15,698.01 736.28,703.92 C738.83,711.01 739.63,723.18 738.00,730.15 C735.12,742.54 727.14,752.60 716.00,757.89 Z"
                  fill="#ffffff"
                />
              </Box>
            </Box>
          )}

          <Box
            sx={{
              position: 'relative',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <CircularProgress
              variant={progress !== undefined ? 'determinate' : 'indeterminate'}
              value={progress}
              color="inherit"
              size={80}
              thickness={2}
              sx={{ color: '#2e934a' }}
            />
            {progress !== undefined ? (
              <Box
                sx={{
                  position: 'absolute',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <Typography
                  variant="caption"
                  component="div"
                  sx={{ color: 'text.primary', fontWeight: 'bold' }}
                >
                  {`${Math.round(progress)}%`}
                </Typography>
              </Box>
            ) : (
              showAIIcon && (
                <AutoAwesome
                  sx={{
                    position: 'absolute',
                    fontSize: 30,
                    color: '#2e934a',
                    animation: 'pulse 2s infinite',
                  }}
                />
              )
            )}
          </Box>
        </Box>

        <Box sx={{ textAlign: 'center', px: 2 }}>
          <Typography
            variant="h4"
            component="p"
            sx={{
              fontWeight: 800,
              mb: 1.5,
              color: 'text.primary',
              fontSize: { xs: '1.5rem', md: '2.125rem' },
            }}
          >
            {message}
          </Typography>
          {displaySubMessage && (
            <Typography
              variant="body1"
              sx={{
                color: 'text.secondary',
                maxWidth: 480,
                mx: 'auto',
                fontWeight: 500,
                lineHeight: 1.6,
              }}
            >
              {displaySubMessage}
            </Typography>
          )}
        </Box>
        <style>
          {`
                  @keyframes pulse {
                      0% { transform: scale(1); opacity: 0.8; }
                      50% { transform: scale(1.2); opacity: 1; }
                      100% { transform: scale(1); opacity: 0.8; }
                  }
                  @keyframes bounce {
                      0%, 100% { transform: translateY(0); }
                      50% { transform: translateY(-20px); }
                  }
                  @keyframes fadeIn {
                      from { opacity: 0; transform: translateY(10px); }
                      to { opacity: 1; transform: translateY(0); }
                  }
              `}
        </style>
      </Backdrop>
    </Portal>
  );
}
